import sys
from pathlib import Path

# main.py, security.py, store.py лежат в папке backend — делаем их импортируемыми в тестах.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
