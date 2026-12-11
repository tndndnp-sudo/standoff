# Chess Autoplay (Stockfish)

Расширение Chrome/Chromium (Manifest V3): читает доску на **Chess.com** и **Lichess**, считает ход локальным Stockfish 19 (WASM, lite-single) и кликает клетки.

Это не чит для Standoff 2: у той игры нет шахматного режима. Цель — браузерные партии, как ты выбрал.

## Сборка

```bash
npm install
npm test
npm run build
```

После `npm run build` WASM копируется в `extension/stockfish/` и в `android/app/src/main/assets/stockfish/` (из `node_modules/stockfish@19.0.1`).

## Установка в браузер

1. Открой `chrome://extensions` (или `edge://extensions`).
2. Включи «Режим разработчика».
3. «Загрузить распакованное» → выбери папку `extension/` этого репозитория.
4. Открой партию на Chess.com или Lichess, кликни иконку расширения, включи «Авто-ход».

Движок крутится локально в service worker, на сервер ходы не уходят.

## Android

APK Standoff 2 **не используется**: это шутер, шахматного режима нет. Скачать его из этой среды нельзя (GitHub CDN закрыт, Drive в чате выключен, вложение > 25 МБ).

Android-приложение (`android/`):

- локальная доска с темами и погодой (косметика);
- 15 пресетов **одного** Stockfish 19 (`UCI_Elo` 1320–3190 из `uci` dump, плюс uncapped);
- авто-ход, стрелка «следующий ход соперника» (это PV движка, не телепатия);
- шкала корреляции с движком — **не** детект чита;
- кнопки Lichess / Chess.com с тем же авто-ходом.

Это **не** 15 разных движков (Komodo/Leela нет в бандле). APK Standoff 2 не используется.

Сборка APK (нужны JDK 17 и Android SDK; в этой среде их нет):

```bash
npm install
npm run build
cd android
gradle assembleDebug
```

Или Android Studio → Open `android/` → Run.

Либо GitHub Actions: workflow `.github/workflows/android.yml`, артефакт `chess-autoplay-debug-apk`.

На телефоне без сборки: браузер **Kiwi** → Extensions → Load unpacked → папка `extension/`.

## Настройки (popup)

- **Авто-ход** — вкл/выкл.
- **Глубина Stockfish** — 1…30, по умолчанию 12 (`config.json` → `defaults.depth`).
- **Задержка** — пауза перед кликом + случайный джиттер 0…800 мс.
- **Цвет** — auto (по ориентации доски), белые или чёрные.

## Ограничения (честно)

- Селекторы DOM — best-effort. Разметка Chess.com/Lichess меняется; если доска не читается, в консоли вкладки будет `[ChessAutoplay]`.
- Ход кликом по координатам клетки. Drag-and-drop, премувы и кастомные доски не обрабатываются.
- FEN без истории: рокировка выводится по стоящим королю/ладьям; поле en passant всегда `-`.
- Превращение: пытается кликнуть диалог; если не нашёл — лог, кликни ферзя сам.
- На живой партии **не проверялось** (в этой среде нет Chess.com/Lichess).
- Авто-ход на рейтинговых сайтах ломает правила и может стоить аккаунта. Это твой риск.

Версии пакетов и пути движка — в `config.json`. Не выдумывай остальные игровые константы: их нет.

## Структура

| путь | зачем |
|---|---|
| `src/boardReader.js` | FEN, координаты, UCI — без DOM |
| `src/autoplay.js` | preflight / легальность хода (chess.js) |
| `src/engine.js` | Stockfish UCI, Node |
| `extension/` | то, что грузится в Chrome |
| `tests/` | изолированные тесты Node |
| `scripts/build.js` | копирует WASM в `extension/stockfish/` и android assets |
| `android/` | исходники Android WebView-приложения |
| `config.json` | версии и дефолты со ссылкой на источник |
