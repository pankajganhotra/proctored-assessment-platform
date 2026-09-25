import { OmitType } from '@nestjs/swagger';
import { CreateUserDto } from '../../users/dto/create-user.dto';

/** Self sign-up is limited to candidate accounts; admins are provisioned by other admins or the seed. */
export class RegisterDto extends OmitType(CreateUserDto, ['role'] as const) {}
