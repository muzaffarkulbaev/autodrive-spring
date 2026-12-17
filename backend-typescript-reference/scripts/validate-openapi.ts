import { resolve } from 'node:path';
import SwaggerParser from '@apidevtools/swagger-parser';

const files = [
  'openapi/autodrive.openapi.yaml',
  'openapi/external/fake-banking.openapi.yaml',
  'openapi/external/fake-payments.openapi.yaml',
  'openapi/external/fake-telephony.openapi.yaml',
  'openapi/external/fake-inventory.openapi.yaml',
];

for (const file of files) {
  await SwaggerParser.validate(resolve(file));
  process.stdout.write(`OK ${file}\n`);
}

