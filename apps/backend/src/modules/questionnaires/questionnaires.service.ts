import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';

import { DatabaseService, DrizzleExecutor } from '../../config/database.service';
import { answerOptions, answers, questionOptions, questionnaireSubmissions, questionnaires, questions, registrations } from '../../../drizzle/schema';

import { CreateQuestionnaireDto } from './dto/create-questionnaire.dto';
import { SaveEventQuestionnaireDto } from './dto/save-event-questionnaire.dto';
import { SubmitQuestionnaireDto } from './dto/submit-questionnaire.dto';

type QuestionnaireRecord = typeof questionnaires.$inferSelect;
type OptionRecord = typeof questionOptions.$inferSelect;

@Injectable()
export class QuestionnairesService {
    constructor(private readonly database: DatabaseService) {}

    private isTextAnswerType(type: string): boolean {
        return type === 'short_text' || type === 'text';
    }

    private isChoiceAnswerType(type: string): boolean {
        return type === 'single_choice' || type === 'multiple_choice';
    }

    private isQuestionnaireAvailable(questionnaire: Pick<QuestionnaireRecord, 'availableFrom' | 'availableUntil'>, now = new Date()): boolean {
        const started = !questionnaire.availableFrom || questionnaire.availableFrom.getTime() <= now.getTime();

        const notExpired = !questionnaire.availableUntil || questionnaire.availableUntil.getTime() >= now.getTime();

        return started && notExpired;
    }

    private async isUserRegistered(eventId: number, userId: number): Promise<boolean> {
        const [registration] = await this.database.db
            .select({ registrationId: registrations.registrationId })
            .from(registrations)
            .where(and(eq(registrations.eventId, eventId), eq(registrations.userId, userId)))
            .limit(1);

        return Boolean(registration);
    }

    async create(dto: CreateQuestionnaireDto) {
        this.validateDates(dto.availableFrom, dto.availableUntil);

        return this.database.db.transaction(async (tx) => {
            const [created] = await tx
                .insert(questionnaires)
                .values({
                    eventId: dto.eventId,
                    title: dto.title.trim(),
                    availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null,
                    availableUntil: dto.availableUntil ? new Date(dto.availableUntil) : null,
                })
                .returning();

            if (!created) {
                throw new BadRequestException('Не удалось создать анкету');
            }

            for (const [questionIndex, questionDto] of (dto.questions ?? []).entries()) {
                const questionOptionsDto = questionDto.options ?? [];
                if (this.isTextAnswerType(questionDto.type) && questionOptionsDto.length > 0) {
                    throw new BadRequestException('У текстового вопроса не должно быть вариантов ответа');
                }
                if (this.isChoiceAnswerType(questionDto.type) && questionOptionsDto.length === 0) {
                    throw new BadRequestException('Добавьте хотя бы один вариант ответа');
                }

                const [createdQuestion] = await tx
                    .insert(questions)
                    .values({
                        questionnaireId: created.questionnaireId,
                        text: questionDto.text.trim(),
                        questionTextType: questionDto.questionTextType ?? 'short_text',
                        type: questionDto.type,
                        isRequired: questionDto.isRequired ?? false,
                        sortOrder: questionDto.sortOrder ?? questionIndex,
                    })
                    .returning();

                if (!createdQuestion) {
                    throw new BadRequestException('Не удалось создать вопрос анкеты');
                }

                const options = (questionDto.options ?? []).map((option, optionIndex) => ({
                    questionId: createdQuestion.questionId,
                    optionText: option.text.trim(),
                    sortOrder: option.sortOrder ?? optionIndex,
                }));

                if (options.length > 0) {
                    await tx.insert(questionOptions).values(options);
                }
            }

            return this.findOneWithQuestions(tx, created.questionnaireId);
        });
    }

    /** Called inside EventsService's shared Drizzle transaction. */
    async replaceForEvent(tx: DrizzleExecutor, eventId: number, items: SaveEventQuestionnaireDto[]) {
        const existingQuestionnaires = await tx.select().from(questionnaires).where(eq(questionnaires.eventId, eventId));

        const existingQuestionnaireMap = new Map(existingQuestionnaires.map((item) => [item.questionnaireId, item]));

        const incomingQuestionnaireIds = new Set<number>();

        // Validate the complete payload before changing data.
        for (const item of items) {
            if (!item.title?.trim()) {
                throw new BadRequestException('Укажите название анкеты');
            }

            this.validateDates(item.availableFrom, item.availableUntil);

            if (item.questionnaireId !== undefined) {
                if (!existingQuestionnaireMap.has(item.questionnaireId)) {
                    throw new BadRequestException('Анкета не принадлежит этому мероприятию');
                }

                if (incomingQuestionnaireIds.has(item.questionnaireId)) {
                    throw new BadRequestException('Повторяется ID анкеты');
                }

                incomingQuestionnaireIds.add(item.questionnaireId);
            }

            const incomingQuestionIds = new Set<number>();

            for (const question of item.questions ?? []) {
                if (!question.text?.trim()) {
                    throw new BadRequestException('Текст вопроса не может быть пустым');
                }

                const options = question.options ?? [];

                if (this.isTextAnswerType(question.type) && options.length > 0) {
                    throw new BadRequestException('У текстового вопроса не должно быть вариантов ответа');
                }

                if (this.isChoiceAnswerType(question.type) && options.length === 0) {
                    throw new BadRequestException('Добавьте хотя бы один вариант ответа');
                }

                for (const option of options) {
                    if (!option.text?.trim()) {
                        throw new BadRequestException('Текст варианта ответа не может быть пустым');
                    }
                }

                if (question.questionId !== undefined) {
                    if (incomingQuestionIds.has(question.questionId)) {
                        throw new BadRequestException('Повторяется ID вопроса');
                    }

                    incomingQuestionIds.add(question.questionId);
                }
            }
        }

        // Remove questionnaires absent from the editor.
        for (const oldQuestionnaire of existingQuestionnaires) {
            if (incomingQuestionnaireIds.has(oldQuestionnaire.questionnaireId)) {
                continue;
            }

            const [submission] = await tx
                .select({
                    submissionId: questionnaireSubmissions.submissionId,
                })
                .from(questionnaireSubmissions)
                .where(eq(questionnaireSubmissions.questionnaireId, oldQuestionnaire.questionnaireId))
                .limit(1);

            if (submission) {
                throw new BadRequestException(`Нельзя удалить анкету "${oldQuestionnaire.title}": на неё уже есть ответы`);
            }

            const oldQuestions = await tx.select({ questionId: questions.questionId }).from(questions).where(eq(questions.questionnaireId, oldQuestionnaire.questionnaireId));

            const oldQuestionIds = oldQuestions.map((question) => question.questionId);

            if (oldQuestionIds.length > 0) {
                const oldOptions = await tx.select({ optionId: questionOptions.optionId }).from(questionOptions).where(inArray(questionOptions.questionId, oldQuestionIds));

                const oldOptionIds = oldOptions.map((option) => option.optionId);

                if (oldOptionIds.length > 0) {
                    await tx.delete(answerOptions).where(inArray(answerOptions.optionId, oldOptionIds));

                    await tx.delete(questionOptions).where(inArray(questionOptions.optionId, oldOptionIds));
                }

                await tx.delete(answers).where(inArray(answers.questionId, oldQuestionIds));

                await tx.delete(questions).where(inArray(questions.questionId, oldQuestionIds));
            }

            await tx.delete(questionnaires).where(eq(questionnaires.questionnaireId, oldQuestionnaire.questionnaireId));
        }

        // Create or update questionnaires and their questions.
        for (const item of items) {
            const title = item.title.trim();
            const availableFrom = item.availableFrom ? new Date(item.availableFrom) : null;
            const availableUntil = item.availableUntil ? new Date(item.availableUntil) : null;

            let questionnaireId: number;

            if (item.questionnaireId !== undefined) {
                questionnaireId = item.questionnaireId;

                await tx.update(questionnaires).set({ title, availableFrom, availableUntil }).where(eq(questionnaires.questionnaireId, questionnaireId));
            } else {
                const [created] = await tx
                    .insert(questionnaires)
                    .values({
                        eventId,
                        title,
                        availableFrom,
                        availableUntil,
                    })
                    .returning({
                        questionnaireId: questionnaires.questionnaireId,
                    });

                if (!created) {
                    throw new BadRequestException('Не удалось создать анкету');
                }

                questionnaireId = created.questionnaireId;
            }

            const oldQuestions = await tx.select().from(questions).where(eq(questions.questionnaireId, questionnaireId));

            const oldQuestionMap = new Map(oldQuestions.map((question) => [question.questionId, question]));

            const incomingQuestionIds = new Set((item.questions ?? []).map((question) => question.questionId).filter((id): id is number => id !== undefined));

            for (const oldQuestion of oldQuestions) {
                if (incomingQuestionIds.has(oldQuestion.questionId)) {
                    continue;
                }

                const [usedAnswer] = await tx.select({ answerId: answers.answerId }).from(answers).where(eq(answers.questionId, oldQuestion.questionId)).limit(1);

                if (usedAnswer) {
                    throw new BadRequestException(`Нельзя удалить вопрос "${oldQuestion.text}": на него уже есть ответы`);
                }

                await tx.delete(questionOptions).where(eq(questionOptions.questionId, oldQuestion.questionId));

                await tx.delete(questions).where(eq(questions.questionId, oldQuestion.questionId));
            }

            for (const [questionIndex, questionDto] of (item.questions ?? []).entries()) {
                const text = questionDto.text.trim();
                const type = questionDto.type;
                const questionTextType = questionDto.questionTextType ?? 'short_text';
                const isRequired = questionDto.isRequired ?? false;
                const sortOrder = questionDto.sortOrder ?? questionIndex;

                let questionId: number;

                if (questionDto.questionId !== undefined) {
                    const oldQuestion = oldQuestionMap.get(questionDto.questionId);

                    if (!oldQuestion) {
                        throw new BadRequestException('Вопрос не принадлежит этой анкете');
                    }

                    const [usedAnswer] = await tx.select({ answerId: answers.answerId }).from(answers).where(eq(answers.questionId, oldQuestion.questionId)).limit(1);

                    if (usedAnswer && (oldQuestion.text !== text || oldQuestion.questionTextType !== questionTextType || oldQuestion.type !== type || oldQuestion.isRequired !== isRequired)) {
                        throw new BadRequestException(`Нельзя изменить вопрос "${oldQuestion.text}": на него уже есть ответы`);
                    }

                    questionId = oldQuestion.questionId;

                    await tx.update(questions).set({ text, questionTextType, type, isRequired, sortOrder }).where(eq(questions.questionId, questionId));
                } else {
                    const [createdQuestion] = await tx
                        .insert(questions)
                        .values({
                            questionnaireId,
                            text,
                            questionTextType,
                            type,
                            isRequired,
                            sortOrder,
                        })
                        .returning({
                            questionId: questions.questionId,
                        });

                    if (!createdQuestion) {
                        throw new BadRequestException('Не удалось создать вопрос');
                    }

                    questionId = createdQuestion.questionId;
                }

                const oldOptions = await tx.select().from(questionOptions).where(eq(questionOptions.questionId, questionId));

                const oldOptionMap = new Map(oldOptions.map((option) => [option.optionId, option]));

                const incomingOptionIds = new Set((questionDto.options ?? []).map((option) => option.optionId).filter((id): id is number => id !== undefined));

                for (const oldOption of oldOptions) {
                    if (incomingOptionIds.has(oldOption.optionId)) {
                        continue;
                    }

                    const [usedOption] = await tx.select({ answerId: answerOptions.answerId }).from(answerOptions).where(eq(answerOptions.optionId, oldOption.optionId)).limit(1);

                    if (usedOption) {
                        throw new BadRequestException(`Нельзя удалить вариант "${oldOption.optionText}": он уже выбран в ответах`);
                    }

                    await tx.delete(questionOptions).where(eq(questionOptions.optionId, oldOption.optionId));
                }

                for (const [optionIndex, optionDto] of (questionDto.options ?? []).entries()) {
                    const optionText = optionDto.text.trim();
                    const optionSortOrder = optionDto.sortOrder ?? optionIndex;

                    if (optionDto.optionId !== undefined) {
                        const oldOption = oldOptionMap.get(optionDto.optionId);

                        if (!oldOption) {
                            throw new BadRequestException('Вариант ответа не принадлежит этому вопросу');
                        }

                        const [usedOption] = await tx.select({ answerId: answerOptions.answerId }).from(answerOptions).where(eq(answerOptions.optionId, oldOption.optionId)).limit(1);

                        if (usedOption && oldOption.optionText !== optionText) {
                            throw new BadRequestException(`Нельзя изменить вариант "${oldOption.optionText}": он уже использован в ответах`);
                        }

                        await tx
                            .update(questionOptions)
                            .set({
                                optionText,
                                sortOrder: optionSortOrder,
                            })
                            .where(eq(questionOptions.optionId, oldOption.optionId));
                    } else {
                        await tx.insert(questionOptions).values({
                            questionId,
                            optionText,
                            sortOrder: optionSortOrder,
                        });
                    }
                }
            }
        }

        return this.findForEventWithExecutor(tx, eventId, 'asc');
    }

    async findForEvent(eventId: number, executor: DrizzleExecutor = this.database.db) {
        return this.findForEventWithExecutor(executor, eventId, 'desc');
    }

    async findAvailableForUser(eventId: number, userId: number) {
        if (!(await this.isUserRegistered(eventId, userId))) {
            throw new ForbiddenException('Для просмотра анкеты необходимо зарегистрироваться на мероприятие');
        }

        const questionnaires = await this.findForEventWithExecutor(this.database.db, eventId, 'desc');

        const now = new Date();

        return questionnaires.filter((questionnaire) => this.isQuestionnaireAvailable(questionnaire, now));
    }

    async submit(questionnaireId: number, userId: number, dto: SubmitQuestionnaireDto) {
        return this.database.db
            .transaction(async (tx) => {
                const questionnaire = await this.findOneWithQuestions(tx, questionnaireId);

                if (!this.isQuestionnaireAvailable(questionnaire)) {
                    throw new ForbiddenException('Анкета сейчас недоступна');
                }

                const [registration] = await tx
                    .select({
                        registrationId: registrations.registrationId,
                    })
                    .from(registrations)
                    .where(and(eq(registrations.eventId, questionnaire.eventId), eq(registrations.userId, userId)))
                    .limit(1);

                if (!registration) {
                    throw new ForbiddenException('Вы не зарегистрированы на мероприятие');
                }

                const [existingSubmission] = await tx
                    .select({
                        submissionId: questionnaireSubmissions.submissionId,
                    })
                    .from(questionnaireSubmissions)
                    .where(and(eq(questionnaireSubmissions.questionnaireId, questionnaireId), eq(questionnaireSubmissions.userId, userId)))
                    .limit(1);

                if (existingSubmission) {
                    throw new ConflictException('Вы уже заполняли эту анкету');
                }

                const questionnaireQuestions = questionnaire.questions;
                const submittedAnswers = dto.answers ?? [];

                const knownQuestionIds = new Set(questionnaireQuestions.map((question) => question.questionId));

                const submittedQuestionIds = new Set<number>();

                for (const answer of submittedAnswers) {
                    if (!knownQuestionIds.has(answer.questionId)) {
                        throw new BadRequestException('В анкете есть неизвестный вопрос');
                    }

                    if (submittedQuestionIds.has(answer.questionId)) {
                        throw new BadRequestException('Один вопрос указан несколько раз');
                    }

                    submittedQuestionIds.add(answer.questionId);

                    if (new Set(answer.optionIds ?? []).size !== (answer.optionIds ?? []).length) {
                        throw new BadRequestException('Один вариант ответа выбран несколько раз');
                    }
                }

                for (const question of questionnaireQuestions) {
                    const answer = submittedAnswers.find((item) => item.questionId === question.questionId);

                    if (!answer) {
                        if (question.isRequired) {
                            throw new BadRequestException(`Заполните обязательный вопрос: ${question.text}`);
                        }

                        continue;
                    }

                    if (this.isTextAnswerType(question.type) && question.isRequired && !answer.textValue?.trim()) {
                        throw new BadRequestException(`Заполните обязательный вопрос: ${question.text}`);
                    }

                    if (question.type === 'single_choice' && question.isRequired && (!answer.optionIds || answer.optionIds.length !== 1)) {
                        throw new BadRequestException(`Выберите один вариант: ${question.text}`);
                    }

                    if (question.type === 'multiple_choice' && question.isRequired && (!answer.optionIds || answer.optionIds.length === 0)) {
                        throw new BadRequestException(`Выберите хотя бы один вариант: ${question.text}`);
                    }

                    if (this.isTextAnswerType(question.type) && (answer.optionIds?.length ?? 0) > 0) {
                        throw new BadRequestException('Для текстового вопроса нельзя выбирать варианты');
                    }

                    if (this.isChoiceAnswerType(question.type) && answer.textValue?.trim()) {
                        throw new BadRequestException('Для вопроса с вариантами нельзя отправлять текстовый ответ');
                    }

                    if (answer.textValue && answer.textValue.length > 10000) {
                        throw new BadRequestException('Текстовый ответ слишком длинный');
                    }

                    if (question.type === 'single_choice' && (answer.optionIds?.length ?? 0) > 1) {
                        throw new BadRequestException('Можно выбрать только один вариант');
                    }

                    const allowedOptionIds = new Set(question.options.map((option) => option.optionId));

                    if ((answer.optionIds ?? []).some((optionId) => !allowedOptionIds.has(optionId))) {
                        throw new BadRequestException('Выбранный вариант не относится к этому вопросу');
                    }
                }

                if (!this.isQuestionnaireAvailable(questionnaire, new Date())) {
                    throw new ForbiddenException('Время заполнения анкеты истекло');
                }

                const [submission] = await tx.insert(questionnaireSubmissions).values({ questionnaireId, userId }).returning({
                    submissionId: questionnaireSubmissions.submissionId,
                });

                if (!submission) {
                    throw new BadRequestException('Не удалось сохранить ответы анкеты');
                }

                for (const item of submittedAnswers) {
                    const question = questionnaireQuestions.find((candidate) => candidate.questionId === item.questionId);

                    if (!question) continue;

                    const [savedAnswer] = await tx
                        .insert(answers)
                        .values({
                            submissionId: submission.submissionId,
                            questionId: question.questionId,
                            textValue: this.isTextAnswerType(question.type) ? (item.textValue?.trim() || null) : null,
                        })
                        .returning({ answerId: answers.answerId });

                    if (!savedAnswer) {
                        throw new BadRequestException('Не удалось сохранить ответ');
                    }

                    const optionIds = item.optionIds ?? [];

                    if (optionIds.length > 0) {
                        await tx.insert(answerOptions).values(
                            optionIds.map((optionId) => ({
                                answerId: savedAnswer.answerId,
                                optionId,
                            })),
                        );
                    }
                }

                return {
                    message: 'Ответы успешно сохранены',
                    submissionId: submission.submissionId,
                };
            })
            .catch((error: unknown) => {
                if (this.getPostgresErrorCode(error) === '23505') {
                    throw new ConflictException('Вы уже заполняли эту анкету');
                }

                throw error;
            });
    }

    private async findForEventWithExecutor(executor: DrizzleExecutor, eventId: number, order: 'asc' | 'desc') {
        const questionnaireRows = await executor
            .select()
            .from(questionnaires)
            .where(eq(questionnaires.eventId, eventId))
            .orderBy(order === 'asc' ? asc(questionnaires.questionnaireId) : desc(questionnaires.questionnaireId));

        return Promise.all(questionnaireRows.map((questionnaire) => this.findOneWithQuestions(executor, questionnaire.questionnaireId)));
    }

    private async findOneWithQuestions(executor: DrizzleExecutor, questionnaireId: number) {
        const [questionnaire] = await executor.select().from(questionnaires).where(eq(questionnaires.questionnaireId, questionnaireId)).limit(1);

        if (!questionnaire) {
            throw new NotFoundException('Анкета не найдена');
        }

        const questionRows = await executor.select().from(questions).where(eq(questions.questionnaireId, questionnaireId)).orderBy(asc(questions.sortOrder), asc(questions.questionId));

        const questionIds = questionRows.map((question) => question.questionId);

        const optionRows =
            questionIds.length > 0
                ? await executor.select().from(questionOptions).where(inArray(questionOptions.questionId, questionIds)).orderBy(asc(questionOptions.sortOrder), asc(questionOptions.optionId))
                : [];

        const optionsByQuestion = new Map<number, OptionRecord[]>();

        for (const option of optionRows) {
            const current = optionsByQuestion.get(option.questionId) ?? [];

            current.push(option);
            optionsByQuestion.set(option.questionId, current);
        }

        return {
            ...questionnaire,
            questions: questionRows.map((question) => ({
                ...question,
                options: optionsByQuestion.get(question.questionId) ?? [],
            })),
        };
    }

    private validateDates(availableFrom?: string | null, availableUntil?: string | null): void {
        if (availableFrom && availableUntil && new Date(availableFrom) >= new Date(availableUntil)) {
            throw new BadRequestException('Дата окончания должна быть позже даты начала');
        }
    }

    private getPostgresErrorCode(error: unknown): string | undefined {
        if (typeof error !== 'object' || error === null || !('code' in error)) {
            return undefined;
        }

        return typeof error.code === 'string' ? error.code : undefined;
    }
}
