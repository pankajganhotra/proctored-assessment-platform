import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { FilterQuery, Model, Types } from 'mongoose';
import { escapeRegex } from '../../common/utils/regex';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { User, UserDocument } from './schemas/user.schema';

const BCRYPT_ROUNDS = 10;

type UserRecord = Pick<User, 'name' | 'email' | 'role' | 'createdAt'> & { _id: Types.ObjectId };

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly userModel: Model<UserDocument>) {}

  static toResponse(user: UserRecord): UserResponseDto {
    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    };
  }

  async create(dto: CreateUserDto): Promise<UserResponseDto> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = await this.userModel.create({
      name: dto.name,
      email: dto.email,
      role: dto.role,
      passwordHash,
    });
    return UsersService.toResponse(user);
  }

  async emailExists(email: string): Promise<boolean> {
    return (await this.userModel.exists({ email: email.toLowerCase() })) !== null;
  }

  /** Returns the user together with the password hash; only for credential checks. */
  findByEmailWithPassword(email: string) {
    return this.userModel
      .findOne({ email: email.toLowerCase() })
      .select('+passwordHash')
      .lean()
      .exec();
  }

  async findById(id: string): Promise<UserResponseDto | null> {
    const user = await this.userModel.findById(id).lean().exec();
    return user ? UsersService.toResponse(user) : null;
  }

  async getById(id: string): Promise<UserResponseDto> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async list(query: ListUsersQueryDto): Promise<UserResponseDto[]> {
    const filter: FilterQuery<UserDocument> = {};
    if (query.role) {
      filter.role = query.role;
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ name: pattern }, { email: pattern }];
    }
    const users = await this.userModel.find(filter).sort({ name: 1 }).limit(200).lean().exec();
    return users.map(UsersService.toResponse);
  }

  /** Resolves which of the given ids belong to existing users with the given role. */
  async findExistingIdsByRole(ids: string[], role: User['role']): Promise<string[]> {
    const users = await this.userModel
      .find({ _id: { $in: ids }, role })
      .select('_id')
      .lean()
      .exec();
    return users.map((u) => u._id.toString());
  }

  verifyPassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
