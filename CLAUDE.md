# CLAUDE.md

## Что это

Статический сайт (PWA) для подготовки к тесту на гражданство Канады по брошюре
«Discover Canada». Брошюра поблочно, озвучка с подсветкой, ключевые факты, тесты по главам,
пробный экзамен, «Мой город и провинция», офлайн-режим. Языки: EN (оригинал), RU (перевод автора),
UK (машинный перевод). Без бэкенда и аккаунтов: прогресс в `localStorage`.

- Репозиторий: https://github.com/discover-canada-test/discover-canada-test.github.io
- Сайт: https://discover-canada-test.github.io/ (`base: '/'` в `vite.config.ts`, не менять)
- Требования: `SPEC.md`, главы: `docs/STRUCTURE.md`, макеты: `design/`
- Озвучка RU (ElevenLabs): **полное ТЗ, состояние и план — `docs/TZ-ozvuchka-RU.md`**, команды — `tools/tts/README.md`

## Стек и структура

Vite + TypeScript, vanilla (без фреймворка). Скрипты данных на Python 3.10+, Node 20+.

```
src/                      код приложения (main.ts, views/, langs.ts, text.ts, audio.ts…)
pwa/sw.js                 шаблон service worker (список файлов подставляет плагин в vite.config.ts)
content/<lang>/*.md       текст брошюры по блокам; ключевые факты: [[точный текст|тип]]
content/questions/        вопросы (формат описан в tools/build_data.py), переводы в questions/<lang>/
content/local.json        города/провинции; вопросы по ним генерирует tools/build_local.py
data/*.json               СГЕНЕРИРОВАНО из content/, но коммитится
public/img/, public/audio/ фото и mp3 диктора (коммитятся)
tools/                    build_data.py, validate.py, extract_images.py, dump_pdf.py, tts/
source/                   PDF брошюры (в git нет)
```

## Команды

```bash
npm install
npm run dev        # http://localhost:5173/
npm run build      # tsc --noEmit && vite build -> dist/
npm run preview    # собранный dist/
npm run data       # content/ -> data/*.json + проверка
npm run validate   # только проверка данных
node tools/tts/tts.mjs --lang ru --plan   # озвучка ElevenLabs (в PowerShell `npm run tts --` теряет аргументы)
```

## Деплой

Каждый пуш в `main` публикуется на GitHub Pages (`.github/workflows/deploy.yml`:
`validate.py` → `npm ci` → `npm run build`). CI не запускает `build_data.py`, поэтому
пересобранные `data/*.json` нужно коммитить вместе с правками `content/`.

## Главные правила

- Перед пушем: `python tools/validate.py` и `npm run build` — оба должны пройти.
- Текст и вопросы правятся в `content/`, не в `data/`; после правки — `npm run data`.
- Строки интерфейса — в коде через `L(ru, en, uk)` из `src/langs.ts`; добавляя строку, давать все три.
- Язык публикуется, только когда есть все 12 глав в `content/<код>/` и вопросы в `content/questions/<код>/`.
- Озвучка платная (кредиты ElevenLabs): сначала `--plan`/`--dry-run`, генерировать только с `--budget`
  и с согласия пользователя. Ключ — в `.env` (в git не попадает), не печатать и не коммитить.
- Аудио (`audio/`) не включать в precache service worker (~60 МБ).
- Текст для диктора: `speechOf()` в `src/text.ts` → словарь `data/tts-fixes.ru.json` → числа словами `src/ru-numbers.ts`.
  Любая правка этого текста меняет id фраз: перед выкладкой проверить `--plan`/`--report`, иначе блоки уйдут на голос устройства
  (страховка — запасные старые записи через `Utt.legacy`, см. ТЗ, раздел 7.3).
- Ударения и звучание проверяет только пользователь на слух. Правки озвучки делать переозвучкой целого текста, не склейкой фраз.
- Промо-ролик: `tools/promo/` (см. ТЗ, раздел 9), результат `promo/promo-ru.mp4`.
- Доступ к `localStorage` оборачивать в try/catch.
- Данные мэров/премьеров в `content/local.json` устаревают после выборов: дата проверки обновляется вручную.
- Пользователь пишет по-русски; README и документация — на русском.
