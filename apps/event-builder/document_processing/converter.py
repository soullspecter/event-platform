import shutil
from pathlib import Path
from document_processing.docx_utils import sanitize_filename
import win32com.client

def convert_via_word(src: Path, dst: Path) -> bool:
    word = None
    doc = None

    try:
        word = win32com.client.DispatchEx("Word.Application")
        word.DisplayAlerts = 0

        doc = word.Documents.Open(
            str(src.absolute()),
            ReadOnly=True,
            AddToRecentFiles=False,
            Visible=False,
        )

        doc.SaveAs(
            str(dst.absolute()),
            FileFormat=16,
        )

        return True

    except Exception as e:
        print(f"    [Word] не удалось: {e}")
        return False

    finally:
        if doc is not None:
            try:
                doc.Close(False)
            except Exception:
                pass

        if word is not None:
            try:
                word.Quit()
            except Exception:
                pass

def process_conversion(src_dir: Path, dst_dir: Path):
    """Находит все .doc/.docx в src_dir, конвертирует в .docx и складывает в dst_dir."""
    dst_dir.mkdir(parents=True, exist_ok=True)
    
    files = [p for p in src_dir.iterdir() if p.suffix.lower() in (".doc", ".docx") and not p.name.startswith("~$")]
    
    for src in files:
        clean_name = sanitize_filename(src.stem)
        dst = dst_dir / f"{clean_name}.docx"
        
        if dst.exists():
            print(f"  [Пропуск] Уже сконвертирован: {dst.name}")
            continue

        if src.suffix.lower() == ".docx":
            shutil.copy(src, dst)
            print(f"  [Копия] {src.name} -> {dst.name}")
            continue

        print(f"  [Конвертация] {src.name}...")
        
        # 1. Пытаемся через MS Word
        if convert_via_word(src, dst):
            print(f"    ✓ Успешно (через Word)")
            continue


        print(f"    ✗ ОШИБКА: Не удалось сконвертировать {src.name}")