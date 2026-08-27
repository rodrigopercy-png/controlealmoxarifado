import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

function buildContext(tenantContext: any): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ tenantContext }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  it('permite acesso quando a rota não exige roles específicos', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    const context = buildContext({ role: 'USUARIO_PADRAO', isSuperAdmin: false });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('permite acesso quando o role do usuário está na lista exigida', () => {
    const reflector = {
      getAllAndOverride: () => ['TENANT_ADMIN'],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    const context = buildContext({ role: 'TENANT_ADMIN', isSuperAdmin: false });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('bloqueia acesso quando o role do usuário NÃO está na lista exigida', () => {
    const reflector = {
      getAllAndOverride: () => ['TENANT_ADMIN'],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    const context = buildContext({ role: 'USUARIO_PADRAO', isSuperAdmin: false });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('Super Admin sempre passa, independentemente do role exigido', () => {
    const reflector = {
      getAllAndOverride: () => ['TENANT_ADMIN'],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    const context = buildContext({ role: 'USUARIO_PADRAO', isSuperAdmin: true });
    expect(guard.canActivate(context)).toBe(true);
  });
});
