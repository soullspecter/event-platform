import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../users/entity/user.entity';

@Entity({ name: 'moderator_invitations' })
export class ModeratorInvitation {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ name: 'token_hash', type: 'varchar', length: 64, unique: true }) tokenHash: string;
    @Column({ name: 'created_by', type: 'integer' }) createdBy: number;
    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'created_by', referencedColumnName: 'userId' }) creator: User;
    @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt: Date;
    @Column({ name: 'used_at', type: 'timestamptz', nullable: true }) usedAt: Date | null;
    @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true }) revokedAt: Date | null;
    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}
