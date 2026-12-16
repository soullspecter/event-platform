/** Drizzle schema reflecting updated_dump_database.sql. This file does not create or alter database objects. */
import { pgTable, integer, smallint, varchar, text, numeric, date, time, timestamp, boolean, uuid, primaryKey, unique, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const answerOptions = pgTable(
    'answer_options',
    {
        answerId: integer('answer_id').notNull(),
        optionId: integer('option_id').notNull(),
    },
    (table) => [primaryKey({ columns: [table.answerId, table.optionId] })],
);

export const answers = pgTable(
    'answers',
    {
        answerId: integer('answer_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        submissionId: integer('submission_id').notNull(),
        questionId: integer('question_id').notNull(),
        textValue: text('text_value'),
    },
    (table) => [unique('uq_answers_submission_question').on(table.submissionId, table.questionId), index('idx_answers_question').on(table.questionId)],
);

export const certificateFontLibrary = pgTable(
    'certificate_font_library',
    {
        fontId: integer('font_id')
            .default(sql`nextval('public.certificate_font_library_font_id_seq'::regclass)`)
            .notNull()
            .primaryKey(),
        family: varchar('family', { length: 100 }).notNull(),
        style: varchar('style', { length: 30 }).default('normal').notNull(),
        displayName: varchar('display_name', { length: 150 }).notNull(),
        storagePath: text('storage_path').notNull(),
        isBuiltin: boolean('is_builtin').default(true).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
    },
    (table) => [unique('uq_certificate_font_family_style').on(table.family, table.style), index('idx_certificate_font_active').on(table.isActive)],
);

export const certificateTemplateFields = pgTable(
    'certificate_template_fields',
    {
        fieldId: integer('field_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        templateId: integer('template_id').notNull(),
        x: numeric('x', { precision: 10, scale: 2 }).notNull(),
        y: numeric('y', { precision: 10, scale: 2 }).notNull(),
        unit: varchar('unit', { length: 10 }).default('percent').notNull(),
        textTemplate: text('text_template')
            .default(sql`E'{last_name}\n{first_name}\n{middle_name}'`)
            .notNull(),
        fontName: varchar('font_name', { length: 100 }).default('Arial').notNull(),
        fontSize: numeric('font_size', { precision: 5, scale: 2 }).default('14').notNull(),
        fontStyle: varchar('font_style', { length: 30 }).default('normal').notNull(),
        fontColor: varchar('font_color', { length: 7 }).default('#000000').notNull(),
        maxWidth: numeric('max_width', { precision: 10, scale: 2 }),
        lineWrap: boolean('line_wrap').default(false).notNull(),
        lineHeight: numeric('line_height', { precision: 5, scale: 2 }).default('1.2').notNull(),
        fieldHeight: numeric('field_height', { precision: 10, scale: 2 }),
        textAlign: varchar('text_align', { length: 10 }).default('center').notNull(),
        fontFilePath: text('font_file_path'),
        autoFit: boolean('auto_fit').default(false).notNull(),
        minFontSize: numeric('min_font_size', { precision: 5, scale: 2 }),
        maxFontSize: numeric('max_font_size', { precision: 5, scale: 2 }),
    },
    (table) => [index('idx_certificate_template_fields_template').on(table.templateId)],
);

export const certificateTemplates = pgTable(
    'certificate_templates',
    {
        templateId: integer('template_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        eventId: integer('event_id').notNull(),
        kind: varchar('kind', { length: 30 }).default('participant').notNull(),
        name: varchar('name', { length: 255 }).notNull(),
        pdfFilePath: text('pdf_file_path').notNull(),
        pageWidth: numeric('page_width', { precision: 10, scale: 2 }).default('210').notNull(),
        pageHeight: numeric('page_height', { precision: 10, scale: 2 }).default('297').notNull(),
        previewPath: text('preview_path'),
        issuanceStartsAt: timestamp('issuance_starts_at', { withTimezone: true, mode: 'date' }),
    },
    (table) => [
        unique('uq_certificate_templates_event_template').on(table.eventId, table.templateId),
        index('idx_certificate_templates_event').on(table.eventId),
        index('idx_certificate_templates_kind').on(table.kind),
    ],
);

export const certificates = pgTable(
    'certificates',
    {
        certificateId: integer('certificate_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        eventId: integer('event_id').notNull(),
        userId: integer('user_id').notNull(),
        templateId: integer('template_id').notNull(),
        filePath: text('file_path'),
        status: varchar('status', { length: 20 }).default('pending').notNull(),
    },
    (table) => [
        unique('uq_certificates_user_template').on(table.userId, table.templateId),
        index('idx_certificates_event_user').on(table.eventId, table.userId),
        index('idx_certificates_template').on(table.templateId),
    ],
);

export const commonScheduleItemNames = pgTable(
    'common_schedule_item_names',
    {
        commonScheduleItemNameId: integer('common_schedule_item_name_id')
            .default(sql`nextval('public.common_schedule_item_names_common_schedule_item_name_id_seq'::regclass)`)
            .notNull()
            .primaryKey(),
        commonItemId: integer('common_item_id').notNull(),
        name: text('name').notNull(),
    },
    (table) => [index('idx_common_schedule_item_names_common_item_id').on(table.commonItemId)],
);

export const commonScheduleItems = pgTable(
    'common_schedule_items',
    {
        commonItemId: integer('common_item_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        eventId: integer('event_id').notNull(),
        locationPlaceId: integer('location_place_id'),
        itemDate: date('item_date', { mode: 'string' }),
        startTime: time('start_time', { withTimezone: false }),
        endTime: time('end_time', { withTimezone: false }),
    },
    (table) => [index('idx_common_schedule_event_date').on(table.eventId, table.itemDate, table.startTime)],
);

export const consentDocuments = pgTable(
    'consent_documents',
    {
        documentId: integer('document_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        name: varchar('name', { length: 255 }).notNull(),
        version: varchar('version', { length: 30 }).notNull(),
        content: text('content').notNull(),
        publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
    },
    (table) => [unique('consent_documents_name_version_key').on(table.name, table.version)],
);

export const eventModerators = pgTable(
    'event_moderators',
    {
        eventId: integer('event_id').notNull(),
        userId: integer('user_id').notNull(),
        assignedAt: timestamp('assigned_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
        revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    },
    (table) => [primaryKey({ columns: [table.eventId, table.userId] }), index('idx_event_moderators_user').on(table.userId)],
);

export const eventTypes = pgTable(
    'event_types',
    {
        eventTypeId: integer('event_type_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        name: varchar('name', { length: 255 }).notNull(),
    },
    (table) => [unique('event_types_name_key').on(table.name)],
);

export const events = pgTable('events', {
    eventId: integer('event_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    title: varchar('title', { length: 255 }),
    description: text('description'),
    startDate: date('start_date', { mode: 'string' }),
    endDate: date('end_date', { mode: 'string' }),
    endsAt: timestamp('ends_at', { withTimezone: true, mode: 'date' }),
    status: varchar('status', { length: 20 }).default('draft').notNull(),
    eventTypeId: integer('event_type_id'),
});

export const locationPlaces = pgTable(
    'location_places',
    {
        locationPlaceId: integer('location_place_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        locationId: integer('location_id').notNull(),
        place: text('place'),
    },
    (table) => [index('idx_location_places_location').on(table.locationId)],
);

export const locations = pgTable(
    'locations',
    {
        locationId: integer('location_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        name: varchar('name', { length: 255 }),
        address: text('address'),
    },
    (table) => [index('idx_locations_name').on(table.name)],
);

export const moderatorInvitations = pgTable(
    'moderator_invitations',
    {
        id: uuid('id').defaultRandom().notNull().primaryKey(),
        tokenHash: varchar('token_hash', { length: 64 }).notNull(),
        status: varchar('status', { length: 20 }).$type<'pending' | 'accepted' | 'cancelled'>().default('pending').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
        eventId: integer('event_id'),
    },
    (table) => [unique('moderator_invitations_token_hash_key').on(table.tokenHash), check('chk_moderator_invitation_status', sql`${table.status} IN ('pending', 'accepted', 'cancelled')`)],
);

export const programSchedule = pgTable(
    'program_schedule',
    {
        programId: integer('program_id').notNull(),
        scheduleItemId: integer('schedule_item_id').notNull(),
    },
    (table) => [primaryKey({ columns: [table.programId, table.scheduleItemId] }), index('idx_program_schedule_slot').on(table.scheduleItemId)],
);

export const programSelections = pgTable(
    'program_selections',
    {
        registrationId: integer('registration_id').notNull(),
        scheduleItemId: integer('schedule_item_id').notNull(),
    },
    (table) => [primaryKey({ columns: [table.registrationId, table.scheduleItemId] }), index('idx_program_selections_schedule').on(table.scheduleItemId)],
);

export const programs = pgTable(
    'programs',
    {
        programId: integer('program_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        eventId: integer('event_id').notNull(),
        name: varchar('name', { length: 255 }),
        description: text('description'),
    },
    (table) => [index('idx_programs_event').on(table.eventId)],
);

export const pushSubscriptions = pgTable(
    'push_subscriptions',
    {
        subscriptionId: integer('subscription_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        userId: integer('user_id').notNull(),
        endpoint: text('endpoint').notNull(),
        p256dh: text('p256dh').notNull(),
        auth: text('auth').notNull(),
    },
    (table) => [unique('push_subscriptions_endpoint_key').on(table.endpoint), index('idx_push_subscriptions_user').on(table.userId)],
);

export const questionOptions = pgTable(
    'question_options',
    {
        optionId: integer('option_id').generatedByDefaultAsIdentity().notNull().primaryKey(),
        questionId: integer('question_id').notNull(),
        optionText: varchar('option_text', { length: 500 }).notNull(),
        sortOrder: integer('sort_order').default(0).notNull(),
    },
    (table) => [index('idx_question_options_question').on(table.questionId)],
);

export const questionnaireSubmissions = pgTable(
    'questionnaire_submissions',
    {
        submissionId: integer('submission_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        questionnaireId: integer('questionnaire_id').notNull(),
        userId: integer('user_id').notNull(),
    },
    (table) => [unique('uq_submissions_questionnaire_user').on(table.questionnaireId, table.userId), index('idx_submissions_user').on(table.userId)],
);

export const questionnaires = pgTable(
    'questionnaires',
    {
        questionnaireId: integer('questionnaire_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        eventId: integer('event_id').notNull(),
        title: varchar('title', { length: 255 }).default('Новая анкета').notNull(),
        availableFrom: timestamp('available_from', { withTimezone: true, mode: 'date' }),
        availableUntil: timestamp('available_until', { withTimezone: true, mode: 'date' }),
        isPublished: boolean('is_published').default(false).notNull(),
        description: text('description'),
    },
    (table) => [index('idx_questionnaires_event').on(table.eventId)],
);

export const questions = pgTable(
    'questions',
    {
        questionId: integer('question_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        questionnaireId: integer('questionnaire_id').notNull(),
        questionTextType: varchar('question_text_type', { length: 20 }).$type<'short_text' | 'text'>().default('short_text').notNull(),
        type: varchar('type', { length: 30 }).default('short_text').notNull(),
        text: text('text').notNull(),
        isRequired: boolean('is_required').default(false).notNull(),
        sortOrder: integer('sort_order').default(0).notNull(),
    },
    (table) => [
        index('idx_questions_questionnaire_order').on(table.questionnaireId, table.sortOrder),
        check('chk_question_type', sql`${table.type} IN ('short_text', 'text', 'single_choice', 'multiple_choice')`),
        check('chk_question_text_type', sql`${table.questionTextType} IN ('short_text', 'text')`),
    ],
);

export const registrations = pgTable(
    'registrations',
    {
        registrationId: integer('registration_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        userId: integer('user_id').notNull(),
        eventId: integer('event_id').notNull(),
        registeredAt: timestamp('registered_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
        attendanceStatus: varchar('attendance_status', { length: 20 }).default('pending').notNull(),
        attendanceMarkedAt: timestamp('attendance_marked_at', { withTimezone: true, mode: 'date' }),
        attendanceMarkedBy: integer('attendance_marked_by'),
    },
    (table) => [
        unique('uq_registrations_user_event').on(table.userId, table.eventId),
        index('idx_registrations_event').on(table.eventId),
        index('idx_registrations_event_attendance').on(table.eventId, table.attendanceStatus),
    ],
);

export const roles = pgTable(
    'roles',
    {
        roleId: smallint('role_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        roleName: varchar('role_name', { length: 100 }).notNull(),
    },
    (table) => [unique('roles_role_name_key').on(table.roleName)],
);

export const scheduleItemNames = pgTable(
    'schedule_item_names',
    {
        scheduleItemNameId: integer('schedule_item_name_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        scheduleItemId: integer('schedule_item_id').notNull(),
        name: varchar('name', { length: 255 }).notNull(),
    },
    (table) => [index('idx_schedule_item_names_schedule').on(table.scheduleItemId)],
);

export const scheduleItems = pgTable('schedule_items', {
    scheduleItemId: integer('schedule_item_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
    locationPlaceId: integer('location_place_id'),
    itemDate: date('item_date', { mode: 'string' }),
    startTime: time('start_time', { withTimezone: false }),
    endTime: time('end_time', { withTimezone: false }),
    name: varchar('name', { length: 255 }),
});

export const userConsents = pgTable(
    'user_consents',
    {
        consentId: integer('consent_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        userId: integer('user_id').notNull(),
        documentId: integer('document_id').notNull(),
        acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
        revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    },
    (table) => [
        uniqueIndex('uq_user_active_consent')
            .on(table.userId, table.documentId)
            .where(sql`revoked_at IS NULL`),
    ],
);

export const users = pgTable(
    'users',
    {
        userId: integer('user_id').generatedAlwaysAsIdentity().notNull().primaryKey(),
        email: text('email').notNull(),
        emailLookupHash: varchar('email_lookup_hash', { length: 64 }).notNull(),
        passwordHash: varchar('password_hash', { length: 255 }).notNull(),
        firstName: text('first_name').notNull(),
        lastName: text('last_name').notNull(),
        middleName: text('middle_name'),
        birthDate: text('birth_date').notNull(),
        roleId: smallint('role_id').notNull(),
    },
    (table) => [unique('users_email_lookup_hash_key').on(table.emailLookupHash), index('idx_users_role').on(table.roleId)],
);

export type AnswerOptions = typeof answerOptions.$inferSelect;
export type NewAnswerOptions = typeof answerOptions.$inferInsert;

export type Answers = typeof answers.$inferSelect;
export type NewAnswers = typeof answers.$inferInsert;

export type CertificateFontLibrary = typeof certificateFontLibrary.$inferSelect;
export type NewCertificateFontLibrary = typeof certificateFontLibrary.$inferInsert;

export type CertificateTemplateFields = typeof certificateTemplateFields.$inferSelect;
export type NewCertificateTemplateFields = typeof certificateTemplateFields.$inferInsert;

export type CertificateTemplates = typeof certificateTemplates.$inferSelect;
export type NewCertificateTemplates = typeof certificateTemplates.$inferInsert;

export type Certificates = typeof certificates.$inferSelect;
export type NewCertificates = typeof certificates.$inferInsert;

export type CommonScheduleItemNames = typeof commonScheduleItemNames.$inferSelect;
export type NewCommonScheduleItemNames = typeof commonScheduleItemNames.$inferInsert;

export type CommonScheduleItems = typeof commonScheduleItems.$inferSelect;
export type NewCommonScheduleItems = typeof commonScheduleItems.$inferInsert;

export type ConsentDocuments = typeof consentDocuments.$inferSelect;
export type NewConsentDocuments = typeof consentDocuments.$inferInsert;

export type EventModerators = typeof eventModerators.$inferSelect;
export type NewEventModerators = typeof eventModerators.$inferInsert;

export type EventTypes = typeof eventTypes.$inferSelect;
export type NewEventTypes = typeof eventTypes.$inferInsert;

export type Events = typeof events.$inferSelect;
export type NewEvents = typeof events.$inferInsert;

export type LocationPlaces = typeof locationPlaces.$inferSelect;
export type NewLocationPlaces = typeof locationPlaces.$inferInsert;

export type Locations = typeof locations.$inferSelect;
export type NewLocations = typeof locations.$inferInsert;

export type ModeratorInvitations = typeof moderatorInvitations.$inferSelect;
export type NewModeratorInvitations = typeof moderatorInvitations.$inferInsert;

export type ProgramSchedule = typeof programSchedule.$inferSelect;
export type NewProgramSchedule = typeof programSchedule.$inferInsert;

export type ProgramSelections = typeof programSelections.$inferSelect;
export type NewProgramSelections = typeof programSelections.$inferInsert;

export type Programs = typeof programs.$inferSelect;
export type NewPrograms = typeof programs.$inferInsert;

export type PushSubscriptions = typeof pushSubscriptions.$inferSelect;
export type NewPushSubscriptions = typeof pushSubscriptions.$inferInsert;

export type QuestionOptions = typeof questionOptions.$inferSelect;
export type NewQuestionOptions = typeof questionOptions.$inferInsert;

export type QuestionnaireSubmissions = typeof questionnaireSubmissions.$inferSelect;
export type NewQuestionnaireSubmissions = typeof questionnaireSubmissions.$inferInsert;

export type Questionnaires = typeof questionnaires.$inferSelect;
export type NewQuestionnaires = typeof questionnaires.$inferInsert;

export type Questions = typeof questions.$inferSelect;
export type NewQuestions = typeof questions.$inferInsert;

export type Registrations = typeof registrations.$inferSelect;
export type NewRegistrations = typeof registrations.$inferInsert;

export type Roles = typeof roles.$inferSelect;
export type NewRoles = typeof roles.$inferInsert;

export type ScheduleItemNames = typeof scheduleItemNames.$inferSelect;
export type NewScheduleItemNames = typeof scheduleItemNames.$inferInsert;

export type ScheduleItems = typeof scheduleItems.$inferSelect;
export type NewScheduleItems = typeof scheduleItems.$inferInsert;

export type UserConsents = typeof userConsents.$inferSelect;
export type NewUserConsents = typeof userConsents.$inferInsert;

export type Users = typeof users.$inferSelect;
export type NewUsers = typeof users.$inferInsert;
