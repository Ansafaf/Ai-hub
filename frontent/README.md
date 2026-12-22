# AI Assistant

Run `npm ci` and `npm run dev` from this directory. Run `npm run lint` and `npm run build` before deployment. Configure the host to serve index.html for conversation routes.

Mock replies are enabled with the following .env values.

```dotenv
VITE_API_URL=http://localhost:4000/api
VITE_USE_MOCK=true
```

Set VITE_USE_MOCK=false and restart Vite to send the conversation to POST /api/chat. The server should return a JSON object with a reply string. Keep provider credentials on the backend.

Theme and conversation history are stored in this browser's localStorage. Use Settings to clear history.
