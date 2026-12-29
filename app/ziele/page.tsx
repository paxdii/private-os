import { redirect } from 'next/navigation';

// Ziele are no longer part of the interface; old links land on Reflexion.
export default function ZieleRedirect() {
  redirect('/reflexion');
}
