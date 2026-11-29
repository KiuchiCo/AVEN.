# AVEN.

**Your entire world, organised.** A connected workspace for projects, tasks, documents, databases, calendar, messaging, files and AI assistance.

Everything you need to run, understand and change AVEN. is in **[AVEN_GUIDE.txt](AVEN_GUIDE.txt)**: setup, project structure, how the files connect, the database, security, environment variables, the development workflow and the operational references (deployment, operations, outside services, testing, website, design system, mobile).

Quick start (Node.js 24.15+, Docker Desktop):

```bash
npm install
cp .env.example .env   # once; then add your Clerk keys
npm run db:up && npm run db:migrate:deploy && npm run db:generate
npm run dev:all        # web on :3000, API on :4000
```
