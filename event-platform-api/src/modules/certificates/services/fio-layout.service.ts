import { Injectable } from '@nestjs/common';

export interface FioParts {
    lastName: string;
    firstName: string;
    middleName?: string | null;
}

export interface FioLayoutSettings {
    /**
     * Максимальная ширина области ФИО.
     * Единицы должны совпадать с единицами measureText.
     */
    maxWidth: number;

    /**
     * Максимальная высота области ФИО.
     */
    maxHeight: number;

    /** Размер шрифта, заданный администратором. */
    preferredFontSize: number;

    /** Минимально допустимый размер шрифта. */
    minFontSize: number;

    /** Межстрочный интервал относительно размера шрифта. */
    lineHeightMultiplier?: number;

    /** Шаг уменьшения размера шрифта. */
    fontSizeStep?: number;
}

export interface FioLayoutResult {
    lines: string[];
    fontSize: number;
    lineHeight: number;
    totalHeight: number;
    layoutType: 'one-line' | 'two-lines' | 'three-lines';
}

export type TextMeasureFunction = (
    text: string,
    fontSize: number,
) => number;

interface FioComponents {
    lastName: string;
    firstName: string;
    middleName: string;
}

@Injectable()
export class FioLayoutService {
    /**
     * Основной метод компоновки ФИО.
     *
     * Переносы выполняются только между фамилией,
     * именем и отчеством.
     *
     * Внутри отдельных слов переносов нет.
     */
    calculateFioLayout(
        fio: FioParts,
        settings: FioLayoutSettings,
        measureText: TextMeasureFunction,
    ): FioLayoutResult {
        this.validateInput(fio, settings);

        const components = this.normalizeFio(fio);

        const componentWidths = {
            lastName: measureText(
                components.lastName,
                settings.preferredFontSize,
            ),
            firstName: measureText(
                components.firstName,
                settings.preferredFontSize,
            ),
            middleName: components.middleName
                ? measureText(
                    components.middleName,
                    settings.preferredFontSize,
                )
                : 0,
        };

        const longParts = this.detectLongParts(
            componentWidths,
            settings.maxWidth,
            components,
        );

        const candidates = this.generateCandidates(
            components,
            longParts,
        );

        const step = settings.fontSizeStep ?? 0.5;
        const lineHeightMultiplier =
            settings.lineHeightMultiplier ?? 1.2;

        /**
         * Сначала пробуем максимальный размер шрифта.
         * Затем постепенно уменьшаем его.
         *
         * При одинаковом размере шрифта предпочтение
         * отдаётся варианту с меньшим количеством строк.
         */
        for (
            let fontSize = settings.preferredFontSize;
            fontSize >= settings.minFontSize;
            fontSize = Math.max(
                settings.minFontSize,
                fontSize - step,
            )
        ) {
            const lineHeight =
                fontSize * lineHeightMultiplier;

            for (const lines of candidates) {
                const widths = lines.map((line) =>
                    measureText(line, fontSize),
                );

                const fitsWidth = widths.every(
                    (width) => width <= settings.maxWidth,
                );

                const totalHeight =
                    lines.length * lineHeight;

                const fitsHeight =
                    totalHeight <= settings.maxHeight;

                if (fitsWidth && fitsHeight) {
                    return {
                        lines,
                        fontSize,
                        lineHeight,
                        totalHeight,
                        layoutType: this.getLayoutType(lines.length),
                    };
                }
            }

            if (fontSize === settings.minFontSize) {
                break;
            }
        }

        throw new Error(
            'Не удалось разместить полное ФИО в заданной области. ' +
            'Увеличьте область ФИО или уменьшите минимальный размер шрифта.',
        );
    }

    /**
     * Определяем, какие составляющие ФИО являются длинными.
     *
     * Составляющая считается длинной, если занимает
     * больше половины доступной ширины.
     *
     * Используется реальная ширина текста, а не количество символов.
     */
    private detectLongParts(
        widths: {
            lastName: number;
            firstName: number;
            middleName: number;
        },
        maxWidth: number,
        components: FioComponents,
    ): {
        lastName: boolean;
        firstName: boolean;
        middleName: boolean;
    } {
        const threshold = maxWidth / 2;

        return {
            lastName:
                widths.lastName > threshold,

            firstName:
                widths.firstName > threshold,

            middleName: components.middleName
                ? widths.middleName > threshold
                : false,
        };
    }

    /**
     * Формируем варианты переноса в зависимости
     * от длины фамилии, имени и отчества.
     *
     * Порядок частей ФИО никогда не меняется.
     */
    private generateCandidates(
        fio: FioComponents,
        longParts: {
            lastName: boolean;
            firstName: boolean;
            middleName: boolean;
        },
    ): string[][] {
        const {
            lastName,
            firstName,
            middleName,
        } = fio;

        const allParts = [
            lastName,
            firstName,
            middleName,
        ].filter(Boolean);

        const longCount = [
            longParts.lastName,
            longParts.firstName,
            longParts.middleName,
        ].filter(Boolean).length;

        const surnameAndName = this.joinParts(
            lastName,
            firstName,
        );

        const nameAndMiddleName = this.joinParts(
            firstName,
            middleName,
        );

        const surnameAndNameAndMiddle = this.joinParts(
            lastName,
            firstName,
            middleName,
        );

        const candidates: string[][] = [];

        const addCandidate = (lines: string[]) => {
            const normalized = lines
                .map((line) => line.trim())
                .filter(Boolean);

            if (
                normalized.length === 0 ||
                normalized.length > 3
            ) {
                return;
            }

            const key = normalized.join('|');

            const alreadyExists = candidates.some(
                (candidate) => candidate.join('|') === key,
            );

            if (!alreadyExists) {
                candidates.push(normalized);
            }
        };

        /**
         * Нет длинных частей:
         * Фамилия Имя Отчество
         */
        if (longCount === 0) {
            addCandidate([surnameAndNameAndMiddle]);

            /**
             * Если вся строка не помещается,
             * пробуем разделить её на две строки.
             */
            addCandidate([
                lastName,
                nameAndMiddleName,
            ]);

            addCandidate([
                surnameAndName,
                middleName,
            ]);

            addCandidate([
                lastName,
                firstName,
                middleName,
            ]);

            return candidates;
        }

        /**
         * Длинная только фамилия:
         *
         * Фамилия
         * Имя Отчество
         */
        if (
            longCount === 1 &&
            longParts.lastName
        ) {
            addCandidate([
                lastName,
                nameAndMiddleName,
            ]);

            addCandidate([
                lastName,
                firstName,
                middleName,
            ]);

            return candidates;
        }

        /**
         * Длинное только имя:
         *
         * Фамилия
         * Имя
         * Отчество
         *
         * Имя не разрываем и не переставляем.
         */
        if (
            longCount === 1 &&
            longParts.firstName
        ) {
            addCandidate([
                lastName,
                firstName,
                middleName,
            ]);

            return candidates;
        }

        /**
         * Длинное только отчество:
         *
         * Фамилия Имя
         * Отчество
         */
        if (
            longCount === 1 &&
            longParts.middleName
        ) {
            addCandidate([
                surnameAndName,
                middleName,
            ]);

            addCandidate([
                lastName,
                firstName,
                middleName,
            ]);

            return candidates;
        }

        /**
         * Две или три длинные составляющие:
         *
         * Фамилия
         * Имя
         * Отчество
         */
        if (longCount >= 2) {
            addCandidate([
                lastName,
                firstName,
                middleName,
            ]);

            return candidates;
        }

        addCandidate(allParts);

        return candidates;
    }

    private normalizeFio(fio: FioParts): FioComponents {
        const lastName = fio.lastName?.trim() ?? '';
        const firstName = fio.firstName?.trim() ?? '';
        const middleName = fio.middleName?.trim() ?? '';

        if (!lastName || !firstName) {
            throw new Error(
                'Для формирования сертификата необходимы фамилия и имя.',
            );
        }

        return {
            lastName,
            firstName,
            middleName,
        };
    }

    private joinParts(...parts: string[]): string {
        return parts
            .map((part) => part.trim())
            .filter(Boolean)
            .join(' ');
    }

    private getLayoutType(
        lineCount: number,
    ): FioLayoutResult['layoutType'] {
        if (lineCount === 1) {
            return 'one-line';
        }

        if (lineCount === 2) {
            return 'two-lines';
        }

        return 'three-lines';
    }

    private validateInput(
        fio: FioParts,
        settings: FioLayoutSettings,
    ): void {
        if (!fio) {
            throw new Error('Не передано ФИО участника.');
        }

        if (
            !Number.isFinite(settings.maxWidth) ||
            settings.maxWidth <= 0
        ) {
            throw new Error('Некорректная ширина области ФИО.');
        }

        if (
            !Number.isFinite(settings.maxHeight) ||
            settings.maxHeight <= 0
        ) {
            throw new Error('Некорректная высота области ФИО.');
        }

        if (
            !Number.isFinite(settings.preferredFontSize) ||
            settings.preferredFontSize <= 0
        ) {
            throw new Error('Некорректный размер шрифта.');
        }

        if (
            !Number.isFinite(settings.minFontSize) ||
            settings.minFontSize <= 0 ||
            settings.minFontSize > settings.preferredFontSize
        ) {
            throw new Error('Некорректный минимальный размер шрифта.');
        }

        if (
            settings.fontSizeStep !== undefined &&
            settings.fontSizeStep <= 0
        ) {
            throw new Error('Шаг уменьшения шрифта должен быть больше нуля.');
        }
    }
}
