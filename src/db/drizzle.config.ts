import { defineConfig } from 'drizzle-kit';
import { getDatabaseAdminConfig } from '../config/env.ts';

const dbConfig = getDatabaseAdminConfig();

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: dbConfig.url
    ? {
        url: dbConfig.url,
      }
    : {
        host: dbConfig.host!,
        ...(dbConfig.port ? { port: dbConfig.port } : {}),
        user: dbConfig.user!,
        password: dbConfig.password!,
        database: dbConfig.database!,
        ssl: dbConfig.ssl,
      },
  verbose: true,
});
