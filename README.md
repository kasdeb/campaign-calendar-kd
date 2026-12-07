# Campaign Calendar

React + Vite + FullCalendar for planning and tracking email campaigns. The React app calls an Azure Functions API deployed with Azure Static Web Apps; the API reads and writes campaign rows in Azure SQL.

## Run the frontend locally

```sh
npm install
npm run dev
```

The production SQL connection string belongs in the Static Web App's backend environment variables as `SQL_CONNECTION_STRING`. Never put it in React code or commit it to GitHub.

## Azure Static Web Apps

- App location: `/`
- API location: `api`
- Output location: `dist`
- Managed API runtime: Node.js 22 (set in `public/staticwebapp.config.json`)

The API routes require a signed-in user. The app uses the Static Web Apps Microsoft sign-in flow and restricts `/api/*` to the `authenticated` role.
