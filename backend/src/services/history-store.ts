/**
 * History Store - JSON file persistence for comparison metadata.
 *
 * Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7
 */

import fs from 'node:fs';
import path from 'node:path';
import { HistoryRecord, PaginatedHistory } from '../types/index.js';

/**
 * Shape of the persisted history JSON file.
 */
interface HistoryFileData {
  version: 1;
  records: HistoryRecord[];
}

/**
 * Custom error class for history storage errors.
 */
export class HistoryStorageError extends Error {
  code = 'HISTORY_STORAGE_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'HistoryStorageError';
  }
}

/**
 * HistoryStore provides local JSON file persistence for comparison metadata.
 * It supports appending records, listing with pagination, and cleanup of expired records.
 */
export class HistoryStore {
  private readonly storagePath: string;
  private readonly filePath: string;
  private readonly retentionDays: number;

  constructor(storagePath: string, retentionDays: number) {
    this.storagePath = storagePath;
    this.filePath = path.join(storagePath, 'history.json');
    this.retentionDays = retentionDays;
  }

  /**
   * Append a new history record and run cleanup of expired records.
   */
  async append(record: HistoryRecord): Promise<void> {
    this.ensureStorageAccessible();
    const data = this.readFile();
    data.records.push(record);
    // Run cleanup on each append
    data.records = this.filterExpiredRecords(data.records);
    this.writeFile(data);
  }

  /**
   * List history records with pagination, sorted by timestamp descending.
   */
  async list(page: number = 1, pageSize: number = 20): Promise<PaginatedHistory> {
    this.ensureStorageAccessible();

    // Clamp pageSize to max 100
    const clampedPageSize = Math.min(Math.max(pageSize, 1), 100);
    const clampedPage = Math.max(page, 1);

    const data = this.readFile();

    // Sort by timestamp descending
    const sorted = data.records.sort((a, b) => {
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

    const totalRecords = sorted.length;
    const totalPages = Math.max(Math.ceil(totalRecords / clampedPageSize), 1);
    const startIndex = (clampedPage - 1) * clampedPageSize;
    const records = sorted.slice(startIndex, startIndex + clampedPageSize);

    return {
      records,
      pagination: {
        totalRecords,
        totalPages,
        currentPage: clampedPage,
        pageSize: clampedPageSize,
      },
    };
  }

  /**
   * Remove expired records based on retention days.
   */
  async cleanup(): Promise<void> {
    this.ensureStorageAccessible();
    const data = this.readFile();
    data.records = this.filterExpiredRecords(data.records);
    this.writeFile(data);
  }

  /**
   * Filter out records older than the retention period.
   */
  private filterExpiredRecords(records: HistoryRecord[]): HistoryRecord[] {
    const cutoff = Date.now() - this.retentionDays * 86400000;
    return records.filter((record) => {
      return new Date(record.timestamp).getTime() > cutoff;
    });
  }

  /**
   * Ensure the storage directory exists and is writable.
   * Throws HistoryStorageError if inaccessible.
   */
  private ensureStorageAccessible(): void {
    try {
      if (!fs.existsSync(this.storagePath)) {
        fs.mkdirSync(this.storagePath, { recursive: true });
      }
      // Check writable by attempting to access
      fs.accessSync(this.storagePath, fs.constants.W_OK);
    } catch {
      throw new HistoryStorageError(
        `Storage path "${this.storagePath}" does not exist or is not writable.`
      );
    }
  }

  /**
   * Read and parse the history JSON file.
   * Handles corruption by renaming the file and creating a fresh one.
   */
  private readFile(): HistoryFileData {
    if (!fs.existsSync(this.filePath)) {
      return this.createEmptyFile();
    }

    try {
      const content = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(content) as HistoryFileData;

      // Basic validation
      if (!parsed || !Array.isArray(parsed.records) || parsed.version !== 1) {
        throw new Error('Invalid history file structure');
      }

      return parsed;
    } catch (error) {
      // Corruption handling: rename with .corrupted suffix, create fresh file
      this.handleCorruptedFile(error);
      return this.createEmptyFile();
    }
  }

  /**
   * Write data to the history JSON file.
   */
  private writeFile(data: HistoryFileData): void {
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  /**
   * Handle a corrupted JSON file by renaming it and logging the error.
   */
  private handleCorruptedFile(error: unknown): void {
    const corruptedPath = `${this.filePath}.corrupted`;

    // If a previous .corrupted file exists, remove it
    if (fs.existsSync(corruptedPath)) {
      fs.unlinkSync(corruptedPath);
    }

    // Rename the corrupted file
    if (fs.existsSync(this.filePath)) {
      fs.renameSync(this.filePath, corruptedPath);
    }

    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[HistoryStore] Corrupted history file detected: ${message}. ` +
      `Renamed to "${corruptedPath}" and created a fresh file.`
    );
  }

  /**
   * Create a new empty history file and return its data.
   */
  private createEmptyFile(): HistoryFileData {
    const data: HistoryFileData = { version: 1, records: [] };
    this.writeFile(data);
    return data;
  }
}
