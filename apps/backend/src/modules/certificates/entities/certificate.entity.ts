import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity({ name: 'certificates' })
@Unique('uq_certificates_user_template', ['userId', 'templateId'])
export class Certificate {
    @PrimaryGeneratedColumn({ name: 'certificate_id', type: 'integer' })
    certificateId: number;

    @Column({ name: 'event_id', type: 'integer' })
    eventId: number;

    @Column({ name: 'user_id', type: 'integer' })
    userId: number;

    @Column({ name: 'template_id', type: 'integer' })
    templateId: number;

    @Column({ name: 'file_path', type: 'text', nullable: true })
    filePath: string | null;
}
