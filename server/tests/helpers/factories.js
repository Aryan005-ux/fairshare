import request from 'supertest';
import { createApp } from '../../src/app.js';

export const app = createApp();

let userCounter = 0;

/**
 * Registers a new user and returns a Supertest agent that keeps their session cookie,
 * so later requests made with `agent` are authenticated as this user.
 */
export async function signUp(overrides = {}) {
  userCounter += 1;
  const credentials = {
    name: `User ${userCounter}`,
    email: `user${userCounter}@example.com`,
    password: 'correct-horse-battery',
    ...overrides,
  };
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send(credentials).expect(201);
  return { agent, user: res.body.data.user, credentials };
}

/**
 * Creates a group owned by a new user, with `memberCount` additional members.
 * Returns the group plus every participant's agent and user record.
 */
export async function createGroupWithMembers(memberCount = 0, groupBody = { name: 'Goa Trip' }) {
  const owner = await signUp();
  const groupRes = await owner.agent.post('/api/groups').send(groupBody).expect(201);
  const group = groupRes.body.data.group;

  const members = [];
  for (let i = 0; i < memberCount; i += 1) {
    const member = await signUp();
    await owner.agent
      .post(`/api/groups/${group._id}/members`)
      .send({ email: member.credentials.email })
      .expect(201);
    members.push(member);
  }

  return { group, owner, members };
}
