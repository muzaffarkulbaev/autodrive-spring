import { resolve } from 'node:path';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApplication } from '../../src/app/create-app.js';
import { api, authHeader, login } from '../helpers/api.js';

type ApiDocument = {
  security?: Array<Record<string, string[]>>;
  paths: Record<string, Record<string, {
    operationId: string;
    security?: Array<Record<string, string[]>>;
    requestBody?: { content?: Record<string, { schema?: object; example?: unknown }> };
    responses: Record<string, { content?: Record<string, { schema: object }> }>;
  }>>;
};

let document: ApiDocument;
const Ajv2020Constructor = Ajv2020 as unknown as new (options: object) => {
  compile(schema: object): ((data: unknown) => boolean) & { errors?: unknown };
};
const addFormatsPlugin = addFormats as unknown as (instance: object) => void;
const ajv = new Ajv2020Constructor({ strict: false, allErrors: true });
addFormatsPlugin(ajv);

beforeAll(async () => {
  document = await SwaggerParser.dereference(resolve('openapi/autodrive.openapi.yaml')) as unknown as ApiDocument;
});

function validateResponse(path: string, method: string, status: number, body: unknown) {
  const schema = document.paths[path]![method]!.responses[String(status)]!.content?.['application/json']?.schema;
  expect(schema, `${method.toUpperCase()} ${path} ${status} has no response schema`).toBeDefined();
  const validate = ajv.compile(schema!);
  const valid = validate(body);
  expect(valid, JSON.stringify(validate.errors, null, 2)).toBe(true);
}

describe('OpenAPI contract', () => {
  it('contains exactly every mounted Express operation', () => {
    const routes = createApplication().routes.map((route) => ({
      method: route.method,
      path: route.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}'),
      operationId: route.operationId,
    }));
    const operations = Object.entries(document.paths).flatMap(([path, item]) =>
      Object.entries(item)
        .filter(([method]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method))
        .map(([method, operation]) => ({ method, path, operationId: operation.operationId })),
    );
    expect(routes.sort((a, b) => a.operationId.localeCompare(b.operationId)))
      .toEqual(operations.sort((a, b) => a.operationId.localeCompare(b.operationId)));
  });

  it('documents authentication failures for every bearer-protected operation', () => {
    for (const [path, item] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(item)) {
        if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
        const protectedByBearer = operation.security?.length !== 0 && (operation.security ?? document.security)?.some((entry) => 'bearerAuth' in entry);
        if (protectedByBearer) expect(operation.responses['401'], `${method.toUpperCase()} ${path} does not document 401`).toBeDefined();
      }
    }
  });

  it('validates every documented JSON request example', () => {
    for (const [path, item] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(item)) {
        const media = operation.requestBody?.content?.['application/json'];
        if (!media?.schema || media.example === undefined) continue;
        const validate = ajv.compile(media.schema);
        expect(validate(media.example), `${method.toUpperCase()} ${path}: ${JSON.stringify(validate.errors)}`).toBe(true);
      }
    }
  });

  it('validates health and authentication responses', async () => {
    const health = await api.get('/api/v1/health');
    validateResponse('/health', 'get', 200, health.body);
    const response = await api.post('/api/v1/auth/login').send({ login: 'm.1', password: 'mgr2026' });
    validateResponse('/auth/login', 'post', 200, response.body);
  });

  it('validates success lists and the common error model', async () => {
    const session = await login();
    const catalog = await api.get('/api/v1/catalog/cars').set(authHeader(session.accessToken));
    validateResponse('/catalog/cars', 'get', 200, catalog.body);
    const deals = await api.get('/api/v1/deals?pageSize=2').set(authHeader(session.accessToken));
    validateResponse('/deals', 'get', 200, deals.body);
    const unauthorized = await api.get('/api/v1/deals');
    validateResponse('/deals', 'get', 401, unauthorized.body);

    const admin = await login('admin', 'admin2026');
    const notifications = await api.get('/api/v1/notifications').set(authHeader(admin.accessToken));
    validateResponse('/notifications', 'get', 200, notifications.body);
  });
});
