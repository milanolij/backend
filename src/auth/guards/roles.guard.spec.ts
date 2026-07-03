import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from './roles.guard';

function createContext(user?: { role: Role }): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('allows access when the user role matches a required role', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.lifeguard]);
    const context = createContext({ role: Role.lifeguard });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('denies access when the user role does not match', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.admin]);
    const context = createContext({ role: Role.pool });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('allows access when no roles metadata is present', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const context = createContext({ role: Role.pool });

    expect(guard.canActivate(context)).toBe(true);
  });
});
