import re
from pathlib import Path

from docx import Document
from docx.table import Table
from docx.enum.section import WD_ORIENT

from document_processing.docx_utils import iter_block_items, delete_element


CHAPTER_PREFIX = r"^\s*(?:\d+(?:\.\d+)*\.?|[ivx]+\.?)?\s*"


KEEP_CHAPTERS = re.compile(
    CHAPTER_PREFIX +
    r"("
    r"место\s+и\s+сроки|"
    r"сроки\s+и\s+место|"
    r"срок\s+и\s+место|"
    r"место\s+и\s+дат[аы]\s+проведения|"
    r"дат[аы]\s+и\s+место\s+проведения|"
    r"место\s+проведения|"
    r"сроки\s+проведения|"
    r"дата\s+проведения|"
    r"программа\s+мероприятия|"
    r"программа\s+фестиваля|"
    r"программа\s+форума|"
    r"программа\s+серии|"
    r"программа\s+работы|"
    r"виды\s+спорта|"
    r"мероприятия\s+фестиваля|"
    r"расписание|"
    r"участники|"
    r"программа|"
    r"порядок\s+проведения\s+(?:акции|мероприятия|фестиваля|форума)\s*[:.]?\s*$|"
    r"проведение\s+акции\s*[:.]?\s*$|"
    r"план\s+мероприятий\s*[:.]?\s*$|"
    r"календарный\s+план\s+мероприятий\s*[:.]?\s*$|"
    r"содержание\s+мероприятия\s*[:.]?\s*$"
    r")",
    re.IGNORECASE
)


DROP_CHAPTERS = re.compile(
    CHAPTER_PREFIX +
    r"("
    r"общие\s+положения|"
    r"цел[ьи]\s+и\s+задачи|"
    r"организатор|"
    r"учредител|"
    r"финанс|"
    r"условия\s+финансирования|"
    r"страхов|"
    r"оргкомитет|"
    r"комитет|"
    r"организационный\s+комитет|"
    r"обеспечение\s+безопасности|"
    r"подведени[ея]\s+итогов|"
    r"условия\s+подведения\s+итогов|"
    r"протест|"
    r"подача\s+заявок|"
    r"контакт|"
    r"заключительн|"
    r"награждени|"
    r"определение\s+победител|"
    r"условия\s+определения|"
    r"жюри|"
    r"условия\s+проведения|"
    r"условия\s+и\s+порядок\s+проведения|"
    r"порядок\s+проведения\s*,\s*(?:сроки\s+подачи|подведение\s+итогов)|"
    r"порядок\s+подачи|"
    r"требования\s+к\s+участникам|"
    r"распределение\s+(прав|зон|обязанностей)|"
    r"заявка|"
    r"критерии|"
    r"приложение\s+\d+|"
    r"положение\s+о\s+порядке|"
    r"рекомендации"
    r")",
    re.IGNORECASE
)


# Разделы, из которых нельзя выйти обычным
# срабатыванием KEEP_CHAPTERS.
LOCKED_DROP_CHAPTERS = re.compile(
    CHAPTER_PREFIX +
    r"("
    r"отч[её]т\s+о\s+реализации|"
    r"содержательный\s+отч[её]т|"
    r"финансовый\s+отч[её]т|"
    r"смета\s+расходов|"
    r"согласие\s+на\s+обработку|"
    r"заявление\s*\(согласие\)|"
    r"конкурсная\s+заявка|"
    r"заявка(?:\s|$)|"
    r"список\s+участников|"
    r"перечень\s+документов"
    r")",
    re.IGNORECASE
)


# Границы приложений.
APPENDIX_RE = re.compile(
    r"^приложение\s*№?\s*\d+\s*\.?$",
    re.IGNORECASE
)


# Разрешённые заголовки программы внутри приложения.
APPENDIX_PROGRAM_RE = re.compile(
    r"^программа"
    r"(?:\s+(?:мероприятия|фестиваля|форума|акции|мероприятий)"
    r"\b[^\n]*)?"
    r"\s*[:.]?$",
    re.IGNORECASE
)


# Подтверждение назначения приложения,
# если заголовок состоит только из слова "Программа".
PROGRAM_SUBTITLE_RE = re.compile(
    r"^"
    r"(?:(?:открытого|городского|тюменского|"
    r"молод[её]жного|регионального|всероссийского)\s+)*"
    r"(?:фестиваля|форума|мероприятия|акции)\b",
    re.IGNORECASE
)


# Отдельный режим обработки этапов конкурса.
CONTEST_STAGES_RE = re.compile(
    CHAPTER_PREFIX +
    r"этапы\s+проведения\s+конкурса\s*[:.]?$",
    re.IGNORECASE
)


# Разрешённые публичные сведения об этапах конкурса.
PUBLIC_CONTEST_STAGE_RE = re.compile(
    CHAPTER_PREFIX +
    r"(?:"
    r"городской\s+конкурс\s+«[^»]+»\s+"
    r"проводится\s+в\s+период\s+с\s+"
    r"\d{1,2}\s+[а-яё]+\s+по\s+"
    r"\d{1,2}\s+[а-яё]+\s+\d{4}\s+года"
    r"|"
    r"\d{1,2}\s+[а-яё]+\s+\d{4}\s+года\s+"
    r"очная\s+защита\s+проектов"
    r"(?:,\s*подведение\s+итогов\s+конкурса)?"
    r")"
    r"\.?\s*$",
    re.IGNORECASE
)


CITY_YEAR_RE = re.compile(
    r"г\.\s*Тюмень,\s*\d{4}\s*год",
    re.IGNORECASE
)


LEGAL_MARKERS_RE = re.compile(
    r"("
    r"стратегией\s+развития|"
    r"федеральным\s+законом|"
    r"распоряжением\s+правительства|"
    r"муниципальным\s+заданием|"
    r"проводится\s+в\s+соответствии|"
    r"в\s+соответствии\s+с|"
    r"указом\s+президента|"
    r"постановлением\s+правительства"
    r")",
    re.IGNORECASE
)


def remove_page_breaks(doc):
    for paragraph in doc.paragraphs:
        for run in paragraph.runs:
            if run._element.xpath(
                './/w:br[@w:type="page"]'
            ):
                run._element.getparent().remove(run._element)


def normalize_docx(src: Path, dst: Path):
    doc = Document(str(src))
    blocks = list(iter_block_items(doc))

    to_delete = set()
    state = "before_title"
    has_wide_table = False

    def get_next_text(index):
        """
        Возвращает следующий непустой абзац.

        Если следующей встречается таблица,
        поиск прекращается.
        """
        for block in blocks[index + 1:]:
            if isinstance(block, Table):
                return ""

            text = (block.text or "").strip()

            if text:
                return text

        return ""

    for i, block in enumerate(blocks):

        # ==========================================
        # ОБРАБОТКА ТАБЛИЦ
        # ==========================================

        if isinstance(block, Table):
            if state != "keep":
                to_delete.add(i)
            elif len(block.columns) > 4:
                has_wide_table = True

            continue

        text = (block.text or "").strip()

        if not text:
            to_delete.add(i)
            continue

        # ==========================================
        # BEFORE_TITLE
        # ==========================================

        if state == "before_title":
            if "ПОЛОЖЕНИЕ" in text.upper():
                state = "unknown"
            else:
                to_delete.add(i)

            continue

        # ==========================================
        # ГРАНИЦА НОВОГО ПРИЛОЖЕНИЯ
        # ==========================================

        if APPENDIX_RE.fullmatch(text):
            state = "appendix_pending"
            to_delete.add(i)
            continue

        # ==========================================
        # ПЕРЕХОД В DROP_LOCKED
        # ==========================================

        if LOCKED_DROP_CHAPTERS.search(text):
            state = "drop_locked"
            to_delete.add(i)
            continue

        # ==========================================
        # DROP_LOCKED
        # ==========================================

        if state == "drop_locked":
            to_delete.add(i)
            continue

        # ==========================================
        # APPENDIX_PENDING
        # ==========================================

        if state == "appendix_pending":

            if APPENDIX_PROGRAM_RE.fullmatch(text):

                is_short_title = re.fullmatch(
                    r"программа\s*[:.]?",
                    text,
                    re.IGNORECASE
                )

                # Если заголовок полный, разрешаем
                # сохранение приложения.
                #
                # Если заголовок состоит только из
                # слова "Программа", проверяем
                # следующий непустой абзац.

                if (
                    not is_short_title
                    or PROGRAM_SUBTITLE_RE.search(
                        get_next_text(i)
                    )
                ):
                    state = "keep"
                    continue

            # Неразрешённое приложение блокируется.
            if DROP_CHAPTERS.search(text):
                state = "drop_locked"

            to_delete.add(i)
            continue

        # ==========================================
        # ОБЩИЕ ФИЛЬТРЫ
        # ==========================================

        if CITY_YEAR_RE.search(text):
            to_delete.add(i)
            continue

        if LEGAL_MARKERS_RE.search(text):
            to_delete.add(i)
            continue

        # ==========================================
        # ПЕРЕХОД В CONTEST_STAGES
        # ==========================================

        if CONTEST_STAGES_RE.fullmatch(text):
            state = "contest_stages"
            continue

        # ==========================================
        # CONTEST_STAGES
        # ==========================================

        if state == "contest_stages":

            # Сохраняем только явно разрешённые
            # публичные сведения об этапах конкурса.
            if PUBLIC_CONTEST_STAGE_RE.fullmatch(text):
                continue

            # Переход к исключённому разделу.
            if (
                len(text) < 200
                and DROP_CHAPTERS.search(text)
            ):
                state = "drop"

            to_delete.add(i)
            continue

        # ==========================================
        # ОСНОВНЫЕ ПЕРЕХОДЫ АВТОМАТА
        # ==========================================

        if len(text) < 200:

            if KEEP_CHAPTERS.search(text):
                state = "keep"
                continue

            if DROP_CHAPTERS.search(text):
                state = "drop"
                to_delete.add(i)
                continue

        # ==========================================
        # DROP
        # ==========================================

        if state == "drop":
            to_delete.add(i)

    # ==============================================
    # УДАЛЕНИЕ ИСКЛЮЧЁННЫХ БЛОКОВ
    # ==============================================

    # При ошибке удаления прерываем нормализацию.
    # Не сохраняем частично очищенный документ.
    for i in sorted(to_delete, reverse=True):
        delete_element(blocks[i])

    remove_page_breaks(doc)

    # ==============================================
    # НАСТРОЙКА ОРИЕНТАЦИИ СТРАНИЦ
    # ==============================================

    if has_wide_table:
        for section in doc.sections:
            section.orientation = WD_ORIENT.LANDSCAPE

            new_width = section.page_height
            new_height = section.page_width

            section.page_width = new_width
            section.page_height = new_height

    # ==============================================
    # УДАЛЕНИЕ ПУСТЫХ НАЧАЛЬНЫХ АБЗАЦЕВ
    # ==============================================

    paragraphs = doc.paragraphs

    while paragraphs and not paragraphs[0].text.strip():
        paragraph = paragraphs[0]._element

        paragraph.getparent().remove(paragraph)
        paragraphs = doc.paragraphs

    # ==============================================
    # СОХРАНЕНИЕ ДОКУМЕНТА
    # ==============================================

    doc.save(str(dst))


def process_normalization(src_dir: Path, dst_dir: Path):
    dst_dir.mkdir(parents=True, exist_ok=True)

    for src in src_dir.glob("*.docx"):
        dst = dst_dir / f"{src.stem}_нормализовано.docx"

        print(f"  [Нормализация] {src.name}")

        try:
            normalize_docx(src, dst)

            print(f"    ✓ Готово: {dst.name}")

        except Exception as e:
            print(f"    ✗ Ошибка: {e}")