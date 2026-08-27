import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Uso: @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
 * Combinar sempre com RolesGuard.
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
