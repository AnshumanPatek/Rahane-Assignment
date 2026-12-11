import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import type { LoginDto, SignupDto } from './dto/credentials.dto';

/** bcrypt cost factor: 2^12 rounds, roughly 250 ms per hash on a small server. */
const BCRYPT_COST = 12;

export interface AuthResult {
  accessToken: string;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  // A real hash of a random string, compared against when the email does not exist so
  // that "unknown email" and "wrong password" take the same time (no user enumeration).
  private readonly dummyHash = bcrypt.hashSync('optionlens-timing-guard', BCRYPT_COST);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async signup(dto: SignupDto): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);
    const user = await this.prisma.user.create({ data: { email: dto.email, passwordHash } });
    return this.issue({ id: user.id, email: user.email });
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? this.dummyHash);
    if (!user || !ok) throw new UnauthorizedException('Invalid email or password');
    return this.issue({ id: user.id, email: user.email });
  }

  private async issue(user: AuthUser): Promise<AuthResult> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email });
    return { accessToken, user };
  }
}
