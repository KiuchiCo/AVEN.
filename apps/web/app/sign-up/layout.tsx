import { WithClerk } from '../clerk-provider';

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <WithClerk>{children}</WithClerk>;
}
