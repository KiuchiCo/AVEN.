import { MeetingDetail } from '../meeting-detail';

export default async function MeetingPage({ params }: { params: Promise<{ meetingId: string }> }) {
  return <MeetingDetail meetingId={(await params).meetingId} />;
}
