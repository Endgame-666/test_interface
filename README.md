# Mini App для бота NotMyVoice

Страница, на которой слушают и выбирают голос для [@voice_changer_6_bot](https://t.me/voice_changer_6_bot). Её раздаёт GitHub Pages: https://endgame-666.github.io/tts_project_mini_app/

Это копия папки `frontend` из репозитория бота. Правьте файлы там, а сюда копируйте готовое содержимое.

```
├── index.html
├── voices.json            голоса: имя, подпись, цвета, настройки
├── audio/                 примеры, по одному mp3 на голос
├── css/styles.css
├── js/app.js
├── js/telegram-web-app.js копия официального скрипта Telegram
└── fonts/                 Roboto Flex, лицензия OFL
```

Скрипт Telegram лежит здесь, чтобы страница открывалась, даже если сайт telegram.org недоступен.

**Посмотреть у себя:** `python -m http.server`, затем http://localhost:8000. Двойным щелчком `index.html` не откроется: браузер не даст странице прочитать `voices.json`. Вне Telegram вместо кнопки «Выбрать этот голос» появляется ссылка на бота.

**Добавить голос:** скрипт `tools/add_voice.py` в репозитории бота обновит там папку `frontend`, останется скопировать её содержимое сюда.

Вопросы: [@endgame_666](https://t.me/endgame_666)
