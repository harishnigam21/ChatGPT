This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Google sign-in

Set `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`,
`NEXT_PUBLIC_FIREBASE_PROJECT_ID` and `NEXT_PUBLIC_FIREBASE_APP_ID` from the
Firebase web app configuration. For Docker Compose, set these in the Compose
environment before building the frontend. Enable Google sign-in and authorize
each frontend hostname in the Firebase project.

The auth service uses Application Default Credentials and requires
`FIREBASE_PROJECT_ID` to match the web app. For local development, set
`GOOGLE_APPLICATION_CREDENTIALS` to the credential file path. The bundled
Compose setup mounts a read-only credential file at runtime. Set
`FIREBASE_ADMIN_CREDENTIALS_FILE` to override the default
`backend/services/auth/serviceAccountKey.json` location. Keep Admin credentials
out of tracked files, frontend environment variables, and container build contexts.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

The build uses the Geist font files bundled with the pinned Next.js package, so
it can compile without contacting a font CDN.

Run `node scripts/smoke.mjs` with the frontend and gateway running to check the
guest page, session expiry, and API response formats. Set `SMOKE_FRONTEND_URL`
and `SMOKE_GATEWAY_URL` when testing different local ports.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
