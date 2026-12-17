# Копия AutoDrive со Spring Boot

Фронтенд в этой папке скопирован без изменений из `../autodrive`. Старый TypeScript backend сохранён в `backend-typescript-reference`; новый сервер расположен в `backend`. Исходный `README.md` описывает старый способ запуска backend, поэтому для Java-версии используйте этот файл и `backend/README.md`.

Запуск PostgreSQL и Java-сервера:

```bash
cd backend
export DB_PASSWORD='пароль вашей отдельной базы autodrive_spring'
./mvnw test
./mvnw spring-boot:run
```

В другом терминале:

```bash
npm install
npm run dev
```

Фронтенд в режиме Vite обращается к `http://localhost:3000/api/v1` через неизменённый `.env.development`. Сборка `dist/index.html`, открытая как `file://`, использует автономное хранилище браузера, как и в оригинальном проекте.

Для отдельной сборки копии используйте `npx vite build`. В исходном `package.json` команда `npm run build` дополнительно копирует HTML в общий родительский файл `../autodrivedemov3.html`.

Документы разработки и OpenAPI-контракт находятся в `backend/docs` и `backend/openapi`. Проверка работающего API: `python3 backend/scripts/smoke.py` из этой папки.
