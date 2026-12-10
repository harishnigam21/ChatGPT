# AI Chat Assistant

## Description

AI Chat Assistant is a full-stack conversational app for asking questions, researching topics with linked sources, getting coding help, and generating images. It streams replies as they are produced, accepts image and PDF attachments for context, and lets signed-in users pick up saved conversations across devices.

## Tech Stack

- **Frontend** — Next.js and React render the chat interface, Tailwind CSS handles styling, and Redux Toolkit manages chat and interface state.
- **Backend** — Node.js and Express power an API gateway and separate authentication, chat, and AI services. The frontend and backend are written in TypeScript.
- **AI and search** — LangGraph routes prompts to conversation, web search, coding, or image generation workflows. LangChain connects the workflows to models through Groq and Google Gemini, and Tavily supplies web search results.
- **Data and media** — MongoDB with Mongoose stores user profiles, conversations, and messages. Cloudinary stores uploaded media and generated images.
- **Authentication** — Firebase Authentication provides Google sign-in, and the authentication service issues the app’s session cookies.
- **Real-time updates** — Streamed HTTP responses show replies as they arrive. Redis Pub/Sub and WebSockets deliver chat updates to signed-in clients.
- **Containerization** — Docker and Docker Compose run the frontend, gateway, backend services, and supporting infrastructure together.
