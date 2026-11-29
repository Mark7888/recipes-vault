import { Role } from '@prisma/client';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/collections.service.js', () => ({ getUserRoleInCollection: vi.fn() }));

const { getUserRoleInCollection } = await import('../services/collections.service.js');
const { requireRole } = await import('./role.middleware.js');

const roleOf = vi.mocked(getUserRoleInCollection);

async function run(gate: ReturnType<typeof requireRole>, req: { userId?: string; params: { id?: string } }) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  const next = vi.fn();
  await gate(req as unknown as Request, res as unknown as Response, next);
  return { status: res.status.mock.calls[0]?.[0] as number | undefined, passed: next.mock.calls.length === 1, req };
}

describe('requireRole', () => {
  it('lets a member with one of the allowed roles through and records the role', async () => {
    roleOf.mockResolvedValue(Role.EDITOR);
    const out = await run(requireRole(Role.OWNER, Role.EDITOR), { userId: 'u', params: { id: 'c' } });
    expect(roleOf).toHaveBeenCalledWith('c', 'u');
    expect(out.passed).toBe(true);
    expect((out.req as { userRole?: Role }).userRole).toBe(Role.EDITOR);
  });

  it.each([Role.EDITOR, Role.VIEWER])('refuses a %s where only the owner is allowed', async (role) => {
    roleOf.mockResolvedValue(role);
    const out = await run(requireRole(Role.OWNER), { userId: 'u', params: { id: 'c' } });
    expect(out).toMatchObject({ status: 403, passed: false });
  });

  it('refuses a user who is not a member at all', async () => {
    roleOf.mockResolvedValue(null);
    const out = await run(requireRole(Role.OWNER, Role.EDITOR, Role.VIEWER), { userId: 'u', params: { id: 'c' } });
    expect(out).toMatchObject({ status: 403, passed: false });
  });

  it('refuses without a user or a collection id, without asking the database', async () => {
    expect(await run(requireRole(Role.VIEWER), { params: { id: 'c' } })).toMatchObject({ status: 403, passed: false });
    expect(await run(requireRole(Role.VIEWER), { userId: 'u', params: {} })).toMatchObject({ status: 403, passed: false });
    expect(roleOf).not.toHaveBeenCalled();
  });
});
