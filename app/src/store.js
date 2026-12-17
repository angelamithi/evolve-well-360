import { DEMO, API } from './config.js';
import { createDemoStore } from './store-demo.js';
import { createApiStore } from './store-api.js';

export async function createStore() {
  return DEMO ? createDemoStore() : createApiStore(API);
}
