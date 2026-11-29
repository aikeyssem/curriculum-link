// IndexedDB 저장소 (브라우저 로컬). 서버·로그인 없음.
// stores: projects(프로젝트), kv(즐겨찾기·장바구니·설정 등 작은 값)
import { openDB, type IDBPDatabase } from 'idb';
import type { Project } from '../types/project';

const DB_NAME = 'curriculum-link';
const DB_VERSION = 1;

let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('projects')) {
          const s = d.createObjectStore('projects', { keyPath: 'id' });
          s.createIndex('updatedAt', 'updatedAt');
        }
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      },
    });
  }
  return dbp;
}

export async function listProjects(): Promise<Project[]> {
  const all = (await (await db()).getAll('projects')) as Project[];
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function getProject(id: string): Promise<Project | undefined> {
  return (await db()).get('projects', id);
}
export async function putProject(p: Project): Promise<void> {
  await (await db()).put('projects', p);
}
export async function deleteProject(id: string): Promise<void> {
  await (await db()).delete('projects', id);
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  try {
    const v = await (await db()).get('kv', key);
    return (v ?? fallback) as T;
  } catch {
    return fallback;
  }
}
export async function kvSet<T>(key: string, value: T): Promise<void> {
  try {
    await (await db()).put('kv', value, key);
  } catch {
    /* 저장 실패는 기능에 영향 없도록 무시 */
  }
}

/** 브라우저가 저장소를 '영구 보관'하도록 요청(지원 브라우저만) */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* noop */
  }
  return null;
}
