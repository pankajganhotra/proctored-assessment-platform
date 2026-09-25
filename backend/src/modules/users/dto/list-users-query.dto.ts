import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { Role } from '../../../common/enums/role.enum';

export class ListUsersQueryDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  /** Case-insensitive match on name or email. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
