import { requireId } from '../../../shared/require-id';
import TaskDetailPage from './task-detail-page';

export default async function TaskPage({ params }: { params: Promise<{ taskId: string }> }) {
  requireId((await params).taskId);
  return <TaskDetailPage />;
}
