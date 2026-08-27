import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RequestWithTenant } from '../common/middleware/tenant-context.middleware';
import { UsersService } from './users.service';
import { InviteUserDto } from './dto/invite-user.dto';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles('TENANT_ADMIN')
  findAll(@Req() req: RequestWithTenant) {
    return this.usersService.findAllByTenant(req.tenantContext!.tenantId!);
  }

  @Post('invite')
  @Roles('TENANT_ADMIN')
  invite(@Req() req: RequestWithTenant, @Body() dto: InviteUserDto) {
    return this.usersService.invite(req.tenantContext!.tenantId!, dto);
  }

  @Delete(':userId')
  @Roles('TENANT_ADMIN')
  remove(@Req() req: RequestWithTenant, @Param('userId') userId: string) {
    return this.usersService.removeFromTenant(req.tenantContext!.tenantId!, userId);
  }
}
