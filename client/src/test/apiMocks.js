import { ApiRequestError } from '../api/client.js';

export const unauthorized = () =>
  new ApiRequestError({ status: 401, code: 'UNAUTHORIZED', message: 'Please log in to continue' });

export const testUser = { _id: 'u1', name: 'Asha Rao', email: 'asha@example.com', upiId: '' };
