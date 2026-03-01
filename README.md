# Electron + React + TypeScript Browser

Минимальный браузер на Electron + React + TypeScript (strict), с вкладками, BrowserView, историей, закладками, внутренними страницами `app://*` и менеджером загрузок.

## Внутренние страницы

- `app://newtab`
- `app://settings`
- `app://history`
- `app://bookmarks`
- `app://downloads`

## Команды

```bash
npm run dev
npm run lint
npm run test
npm run test:e2e
npm run build
```

## Проверки перед релизом

```bash
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run build
```

## Безопасность и надежность

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- preload только с минимальными IPC-методами
- безопасный `app://` протокол только для локальных внутренних страниц
- обработка `uncaughtException` / `unhandledRejection` в main
- ErrorBoundary в renderer
- валидация и безопасное восстановление хранилища bookmarks/history/settings
- дедупликация закладок, лимит истории, безопасная обработка загрузок

## Настройки (app://settings)

- Search engine: Google (архитектура расширяемая).
- Startup: `app://newtab` или восстановление сессии.
- Privacy: блокировка third-party cookies, Do Not Track.
- Appearance: zoom по умолчанию (в процентах).

## Менеджер загрузок (app://downloads)

- Перехват загрузок через `will-download` в main.
- Список: имя файла, объём, прогресс, скорость, статус.
- Действия: Pause / Resume / Cancel / Show in folder.
- Выбор папки загрузок через системный диалог.


## Разрешения сайтов

- Разрешения `camera` / `microphone` / `geolocation` по умолчанию отклоняются до явного решения пользователя.
- В UI показывается подтверждение: **«Разрешить один раз»** или **«Всегда запрещать»**.
- Решение «Всегда запрещать» сохраняется в `settings.privacy.sitePermissions` по домену.
- Разрешены схемы только `app://`, `http://`, `https://` (и `mailto:` во внешний клиент).


## Восстановление сессии

- Сохраняется снапшот вкладок: `url`, `title`, активная вкладка (индекс).
- Сохранение делается с дебаунсом при изменениях и периодически в фоне, а также при закрытии приложения.
- Если предыдущее завершение было нештатным, при старте показывается безопасный диалог: **Restore** / **Start fresh**.
- Не сохраняются приватные вкладки (архитектура подготовлена полем `isPrivate`) и временные `app://` страницы кроме `app://newtab`.


## Горячие клавиши и UX

- `Ctrl/Cmd + F`: панель Find-in-page (Next/Prev, счётчик, `Esc` закрывает).
- `Ctrl/Cmd + L`: фокус в адресную строку.
- `Ctrl/Cmd + T`: новая вкладка.
- `Ctrl/Cmd + W`: закрыть активную вкладку.
- `Ctrl/Cmd + Shift + T`: восстановить последнюю закрытую вкладку.
- `Ctrl/Cmd + Plus/Minus/0`: zoom in / zoom out / reset (c учётом default zoom).
- `Ctrl/Cmd + P`: печать активной страницы.


## Incognito mode

- Можно открыть отдельную инкогнито-вкладку (UI кнопка **Incognito**, shortcut `Ctrl/Cmd+Shift+N`).
- Инкогнито использует отдельный in-memory partition (`session.fromPartition` без `persist:`), без записи cookie/cache на диск.
- Вкладки инкогнито помечаются визуально (`🕶 Incognito`).
- Инкогнито не попадает в историю и не сохраняется в restore-сессию.
- При закрытии последней инкогнито-вкладки данные partition очищаются через `clearStorageData()`.


## Packaging и installers

- `npm run dist` — сборка production + installers для текущей ОС.
- `npm run dist:win` / `npm run dist:mac` / `npm run dist:linux` — таргетные сборки.
- Используется `electron-builder`; в билд включены `dist/**`, `dist-electron/**`, `internal-pages/**`, `preload`.
- Добавлены placeholders для code signing (без секретов) в `build` конфиге.

## Auto-update

- Используется `electron-updater` c безопасным fallback: при недоступности сервера приложение продолжает работать.
- UI в settings: **Проверить обновления**, статус скачивания, **Перезапустить для установки** после загрузки.
- Ошибки обновления логируются и показываются пользователю как статус, без падения приложения.

## Crash reporting и локальные логи

- Включён `crashReporter` с opt-in настройкой `Отправлять отчёты о сбоях` (по умолчанию `off`).
- Без явного согласия отчёты не отправляются на сервер (`uploadToServer: false`).
- Добавлен локальный файл логов main-процесса в `userData/logs` с ротацией по размеру.


## Content Blocker

- Настройка в `app://settings`: **Ad/Tracker blocking** (on/off).
- Встроенный минимальный blocklist + импорт файла (одна строка = домен или wildcard).
- Опционально: блокировать third-party scripts/images отдельным переключателем.
- На панели есть индикатор `🛡` и список последних блокировок для активной вкладки.
- Можно отключить блокировку для текущего сайта (site exception).
- Внутренние `app://` страницы не блокируются.
