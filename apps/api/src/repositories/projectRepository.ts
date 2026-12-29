import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import {
  type CreateProjectInput,
  type ProjectActivity,
  type ProjectRecord,
  inferPatternFromInput,
} from '@escrow-ai/project-spec';
import { projectStore } from '../services/store.js';

export interface ProjectRepository {
  readonly mode: 'memory' | 'postgres';
  init(): Promise<void>;
  listByOwner(ownerId: string): Promise<ProjectRecord[]>;
  getById(id: string): Promise<ProjectRecord | undefined>;
  create(input: CreateProjectInput, ownerId: string): Promise<ProjectRecord>;
  update(id: string, ownerId: string, patch: Partial<ProjectRecord>): Promise<ProjectRecord | undefined>;
  addActivity(id: string, ownerId: string, activity: Omit<ProjectActivity, 'id' | 'timestamp'>): Promise<void>;
  delete(id: string, ownerId: string): Promise<boolean>;
  close?(): Promise<void>;
}

export class InMemoryProjectRepository implements ProjectRepository {
  readonly mode = 'memory' as const;

  async init(): Promise<void> {}

  async listByOwner(ownerId: string): Promise<ProjectRecord[]> {
    return projectStore.list(ownerId);
  }

  async getById(id: string): Promise<ProjectRecord | undefined> {
    return projectStore.get(id);
  }

  async create(input: CreateProjectInput, ownerId: string): Promise<ProjectRecord> {
    return projectStore.create(input, ownerId);
  }

  async update(id: string, ownerId: string, patch: Partial<ProjectRecord>): Promise<ProjectRecord | undefined> {
    const existing = projectStore.get(id);
    if (!existing || existing.ownerId !== ownerId) return undefined;
    return projectStore.update(id, patch);
  }

  async addActivity(
    id: string,
    ownerId: string,
    activity: Omit<ProjectActivity, 'id' | 'timestamp'>
  ): Promise<void> {
    const existing = projectStore.get(id);
    if (!existing || existing.ownerId !== ownerId) return;
    projectStore.addActivity(id, activity);
  }

  async delete(id: string, ownerId: string): Promise<boolean> {
    const existing = projectStore.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    return projectStore.delete(id);
  }
}

interface ProjectRow {
  id: string;
  owner_id: string;
  name: string;
  type: ProjectRecord['type'];
  description: string;
  main_objective: string;
  pattern: string;
  target_network: ProjectRecord['targetNetwork'];
  status: ProjectRecord['status'];
  created_at: Date | string;
  updated_at: Date | string;
  desired_functionality: ProjectRecord['desiredFunctionality'];
  technical_requirements: ProjectRecord['technicalRequirements'];
  constraints_json: ProjectRecord['constraints'];
  spec_json: ProjectRecord['specification'] | null;
  architecture_json: ProjectRecord['architecture'];
  files_json: ProjectRecord['files'];
  verification_json: ProjectRecord['verification'];
  verification_history_json: ProjectRecord['verificationHistory'];
  conversations_json: ProjectRecord['conversations'];
  activities_json: ProjectRecord['activities'];
  active_job_json: ProjectRecord['activeJob'];
}

export class PostgresProjectRepository implements ProjectRepository {
  readonly mode = 'postgres' as const;
  private pool: Pool;
  private initialized = false;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 5000 });
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const here = path.dirname(fileURLToPath(import.meta.url));
    const dbDir = path.resolve(here, '../db');
    const sql1 = await fs.readFile(path.join(dbDir, '001_initial.sql'), 'utf8');
    const sql2 = await fs.readFile(path.join(dbDir, '002_project_jsonb.sql'), 'utf8');
    const sql3 = await fs.readFile(path.join(dbDir, '003_consolidate_ownership.sql'), 'utf8');
    const sql4 = await fs.readFile(path.join(dbDir, '004_wallet_only_auth.sql'), 'utf8');
    await this.pool.query(sql1);
    await this.pool.query(sql2);
    await this.pool.query(sql3);
    await this.pool.query(sql4);
    this.initialized = true;
  }

  private mapRow(row: ProjectRow): ProjectRecord {
    return {
      id: row.id,
      ownerId: row.owner_id,
      name: row.name,
      type: row.type,
      description: row.description,
      mainObjective: row.main_objective,
      desiredFunctionality: row.desired_functionality || [],
      technicalRequirements: row.technical_requirements || [],
      constraints: row.constraints_json || [],
      targetNetwork: row.target_network,
      pattern: row.pattern as ProjectRecord['pattern'],
      status: row.status,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      specification: row.spec_json || null,
      architecture: row.architecture_json || null,
      files: row.files_json || [],
      verification: row.verification_json || null,
      verificationHistory: row.verification_history_json || [],
      conversations: row.conversations_json || [],
      activities: row.activities_json || [],
      activeJob: row.active_job_json || null,
    };
  }

  async listByOwner(ownerId: string): Promise<ProjectRecord[]> {
    await this.init();
    const { rows } = await this.pool.query<ProjectRow>(
      `SELECT p.*, ps.spec_json
       FROM projects p
       LEFT JOIN project_specifications ps ON ps.project_id = p.id
       WHERE p.owner_id = $1
       ORDER BY p.updated_at DESC`,
      [ownerId]
    );
    return rows.map((r) => this.mapRow(r));
  }

  async getById(id: string): Promise<ProjectRecord | undefined> {
    await this.init();
    const { rows } = await this.pool.query<ProjectRow>(
      `SELECT p.*, ps.spec_json
       FROM projects p
       LEFT JOIN project_specifications ps ON ps.project_id = p.id
       WHERE p.id = $1`,
      [id]
    );
    return rows[0] ? this.mapRow(rows[0]) : undefined;
  }

  async create(input: CreateProjectInput, ownerId: string): Promise<ProjectRecord> {
    await this.init();
    const id = randomUUID();
    const now = new Date().toISOString();
    const pattern =
      input.pattern || inferPatternFromInput(input.type, `${input.description} ${input.mainObjective}`);

    const conversations: ProjectRecord['conversations'] = [
      {
        id: randomUUID(),
        role: 'system',
        content: `Project "${input.name}" created (${input.type}). Ready to analyze requirements.`,
        timestamp: now,
        isDemo: false,
      },
    ];
    const activities: ProjectRecord['activities'] = [
      {
        id: randomUUID(),
        timestamp: now,
        stage: 'created',
        message: `Created ${input.type} project "${input.name}".`,
        status: 'info',
      },
    ];

    await this.pool.query(
      `INSERT INTO projects (
        id, owner_id, name, type, description, main_objective, pattern, target_network, status,
        desired_functionality, technical_requirements, constraints_json, conversations_json, activities_json,
        created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [
        id,
        ownerId,
        input.name,
        input.type,
        input.description,
        input.mainObjective,
        pattern,
        input.targetNetwork,
        'draft',
        JSON.stringify(input.desiredFunctionality),
        JSON.stringify(input.technicalRequirements),
        JSON.stringify(input.constraints),
        JSON.stringify(conversations),
        JSON.stringify(activities),
        now,
        now,
      ]
    );

    const created = await this.getById(id);
    if (!created) throw new Error('Failed to read created project from PostgreSQL');
    return created;
  }

  async update(id: string, ownerId: string, patch: Partial<ProjectRecord>): Promise<ProjectRecord | undefined> {
    await this.init();
    const existing = await this.getById(id);
    if (!existing || existing.ownerId !== ownerId) return undefined;

    const merged: ProjectRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    await this.pool.query(
      `UPDATE projects SET
        name = $1,
        description = $2,
        pattern = $3,
        target_network = $4,
        status = $5,
        architecture_json = $6,
        files_json = $7,
        verification_json = $8,
        verification_history_json = $9,
        conversations_json = $10,
        activities_json = $11,
        active_job_json = $12,
        updated_at = $13
       WHERE id = $14 AND owner_id = $15`,
      [
        merged.name,
        merged.description,
        merged.pattern,
        merged.targetNetwork,
        merged.status,
        merged.architecture ? JSON.stringify(merged.architecture) : null,
        JSON.stringify(merged.files),
        merged.verification ? JSON.stringify(merged.verification) : null,
        JSON.stringify(merged.verificationHistory),
        JSON.stringify(merged.conversations),
        JSON.stringify(merged.activities),
        merged.activeJob ? JSON.stringify(merged.activeJob) : null,
        merged.updatedAt,
        id,
        ownerId,
      ]
    );

    if (patch.specification !== undefined && merged.specification) {
      const existingSpec = await this.pool.query(
        'SELECT id FROM project_specifications WHERE project_id = $1',
        [id]
      );
      if (existingSpec.rows.length > 0) {
        await this.pool.query(
          `UPDATE project_specifications
           SET spec_json = $1, approved = $2, approved_at = $3, updated_at = $4
           WHERE project_id = $5`,
          [
            JSON.stringify(merged.specification),
            merged.specification.approved,
            merged.specification.approvedAt || null,
            merged.updatedAt,
            id,
          ]
        );
      } else {
        await this.pool.query(
          `INSERT INTO project_specifications (id, project_id, schema_version, spec_json, approved, approved_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            randomUUID(),
            id,
            merged.specification.schemaVersion,
            JSON.stringify(merged.specification),
            merged.specification.approved,
            merged.specification.approvedAt || null,
            merged.updatedAt,
          ]
        );
      }
    }

    return this.getById(id);
  }

  async addActivity(
    id: string,
    ownerId: string,
    activity: Omit<ProjectActivity, 'id' | 'timestamp'>
  ): Promise<void> {
    const existing = await this.getById(id);
    if (!existing || existing.ownerId !== ownerId) return;
    const next = [
      {
        id: randomUUID(),
        timestamp: new Date().toISOString(),
        ...activity,
      },
      ...existing.activities,
    ];
    await this.update(id, ownerId, { activities: next });
  }

  async delete(id: string, ownerId: string): Promise<boolean> {
    await this.init();
    const res = await this.pool.query('DELETE FROM projects WHERE id = $1 AND owner_id = $2', [
      id,
      ownerId,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export function createProjectRepository(databaseUrl?: string): ProjectRepository {
  if (databaseUrl && databaseUrl.trim().length > 0) {
    return new PostgresProjectRepository(databaseUrl);
  }
  return new InMemoryProjectRepository();
}
