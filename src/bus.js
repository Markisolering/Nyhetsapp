import { EventEmitter } from 'node:events';
// Intern händelsebuss: pipeline -> SSE-klienter
export const bus = new EventEmitter();
bus.setMaxListeners(500);
