import { describe, it, expect, vi, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { errorHandler } from '../../src/middleware/errorHandler.js';

/** Runs the error handler with a minimal fake response and returns what it sent. */
function handle(err) {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  errorHandler(err, {}, res, () => {});
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
}

afterEach(() => vi.restoreAllMocks());

describe('errorHandler', () => {
  it('turns a Mongoose validation error into a 400 with field details', () => {
    const err = new mongoose.Error.ValidationError();
    err.addError('name', new mongoose.Error.ValidatorError({ path: 'name', message: 'Too long' }));

    const { status, body } = handle(err);

    expect(status).toBe(400);
    expect(body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: [{ path: 'name', message: 'Too long' }],
    });
  });

  it('turns an invalid id (CastError) into a 400 naming the field', () => {
    const err = new mongoose.Error.CastError('ObjectId', 'nope', 'groupId');

    const { status, body } = handle(err);

    expect(status).toBe(400);
    expect(body.error.message).toBe('Invalid value for groupId');
  });

  it('turns a duplicate-key error into a 409 naming the field', () => {
    const err = Object.assign(new Error('E11000 duplicate key'), {
      code: 11000,
      keyValue: { email: 'asha@example.com' },
    });

    const { status, body } = handle(err);

    expect(status).toBe(409);
    expect(body.error).toMatchObject({ code: 'CONFLICT', details: { fields: ['email'] } });
  });

  it.each([
    ['MongoNetworkError', 'connection reset'],
    ['MongooseServerSelectionError', 'timed out'],
    ['MongooseError', 'Client must be connected before running operations: not connected'],
  ])('reports %s as 503 database unavailable', (name, message) => {
    const err = Object.assign(new Error(message), { name });

    const { status, body } = handle(err);

    expect(status).toBe(503);
    expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('hides the details of an unexpected error behind a generic 500', () => {
    const err = new Error(
      'Cannot read properties of undefined (reading "members") at /app/src/x.js',
    );

    const { status, body } = handle(err);

    expect(status).toBe(500);
    expect(body).toEqual({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    expect(JSON.stringify(body)).not.toMatch(/members|x\.js/);
  });
});
