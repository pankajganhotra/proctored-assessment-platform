import { Body, ConflictException, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UsersService } from './users.service';

@ApiTags('users (admin)')
@ApiBearerAuth()
@Roles(Role.Admin)
@Controller('admin/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** Lists users, typically candidates to pick from when assigning an assessment. */
  @Get()
  list(@Query() query: ListUsersQueryDto): Promise<UserResponseDto[]> {
    return this.usersService.list(query);
  }

  /** Creates an admin or candidate account. */
  @Post()
  async create(@Body() dto: CreateUserDto): Promise<UserResponseDto> {
    if (await this.usersService.emailExists(dto.email)) {
      throw new ConflictException('An account with this email already exists');
    }
    return this.usersService.create(dto);
  }
}
