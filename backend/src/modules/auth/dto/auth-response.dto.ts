import { UserResponseDto } from '../../users/dto/user-response.dto';

export class AuthResponseDto {
  accessToken: string;
  /** Token lifetime as configured, e.g. "8h". */
  expiresIn: string;
  user: UserResponseDto;
}
