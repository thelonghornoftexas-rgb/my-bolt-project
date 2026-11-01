import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface CandidateRow {
  candidate_id: string;
  candidate_name: string;
  party: string;
  contest_name: string;
  precinct_scope: string;
  description: string | null;
}

export interface TallyRow {
  candidate_id: string;
  candidate_name: string;
  party: string;
  contest_name: string;
  vote_count: number;
}

export async function fetchCandidates(): Promise<CandidateRow[]> {
  const { data, error } = await supabase
    .from('ballot_candidates')
    .select('candidate_id, candidate_name, party, contest_name, precinct_scope, description')
    .eq('contest_name', 'Presidential Election')
    .order('candidate_name');

  if (error) throw error;
  return data ?? [];
}

export async function fetchLiveTally(): Promise<TallyRow[]> {
  const { data, error } = await supabase.rpc('get_live_tally');
  if (error) throw error;
  return (data ?? []) as TallyRow[];
}

export async function castBallot(candidateId: string): Promise<void> {
  const { error } = await supabase
    .from('anonymous_ballot_box')
    .insert({
      precinct_id: 'P-014',
      contest_name: 'Presidential Election',
      candidate_id: candidateId,
    });
  if (error) throw error;
}

export interface ZkpBallotInsert {
  poll_id?: string;
  candidate_id?: string;
  encrypted_vote_payload: string;
  receipt_hash: string;
  nullifier?: string;
  zk_commitment?: string;
  zk_proof?: Record<string, unknown>;
  merkle_root?: string;
  receipt_code?: string;
}

export async function castZkpBallot(ballot: ZkpBallotInsert): Promise<void> {
  const { error } = await supabase
    .from('anonymous_ballot_box')
    .insert({
      precinct_id: 'P-014',
      contest_name: 'Presidential Election',
      encrypted_vote_payload: ballot.encrypted_vote_payload,
      receipt_hash: ballot.receipt_hash,
      nullifier: ballot.nullifier,
      zk_commitment: ballot.zk_commitment,
      zk_proof: ballot.zk_proof,
      merkle_root: ballot.merkle_root,
      receipt_code: ballot.receipt_code,
    });
  if (error) throw error;
}

export async function fetchBallotByReceipt(receiptHash: string): Promise<{
  receipt_hash: string;
  encrypted_vote_payload: string | null;
  cast_at: string;
  receipt_code: string | null;
} | null> {
  const { data, error } = await supabase
    .from('anonymous_ballot_box')
    .select('receipt_hash, encrypted_vote_payload, cast_at, receipt_code')
    .eq('receipt_hash', receiptHash)
    .maybeSingle();
  if (error) return null;
  return data as { receipt_hash: string; encrypted_vote_payload: string | null; cast_at: string; receipt_code: string | null } | null;
}

export async function fetchBallotByReceiptCode(code: string): Promise<{
  receipt_hash: string;
  encrypted_vote_payload: string | null;
  cast_at: string;
  receipt_code: string | null;
} | null> {
  const { data, error } = await supabase
    .from('anonymous_ballot_box')
    .select('receipt_hash, encrypted_vote_payload, cast_at, receipt_code')
    .eq('receipt_code', code.toUpperCase())
    .maybeSingle();
  if (error) return null;
  return data as { receipt_hash: string; encrypted_vote_payload: string | null; cast_at: string; receipt_code: string | null } | null;
}

export async function fetchAuditLog(limit = 100): Promise<unknown[]> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .order('sequence_number', { ascending: false })
    .limit(limit);
  if (error) return [];
  return data ?? [];
}

export async function fetchVoterTurnout(): Promise<{
  totalRegistered: number;
  totalVoted: number;
  turnoutPercent: number;
}> {
  const { count: registered, error: regErr } = await supabase
    .from('voter_registry')
    .select('*', { count: 'exact', head: true });
  if (regErr) return { totalRegistered: 0, totalVoted: 0, turnoutPercent: 0 };

  const { count: voted, error: voteErr } = await supabase
    .from('anonymous_ballot_box')
    .select('*', { count: 'exact', head: true });
  if (voteErr) return { totalRegistered: registered ?? 0, totalVoted: 0, turnoutPercent: 0 };

  const totalReg = registered ?? 0;
  const totalVot = voted ?? 0;
  return {
    totalRegistered: totalReg,
    totalVoted: totalVot,
    turnoutPercent: totalReg > 0 ? (totalVot / totalReg) * 100 : 0,
  };
}

// ── Auth + Profiles + Connections ──────────────────────────────────────────

export interface Profile {
  id: string;
  username: string;
  nickname: string;
  party_affiliation: string | null;
  has_voted: boolean;
  bio: string | null;
  avatar_url: string | null;
  created_at: string;
  full_legal_name: string | null;
  agency_id: string | null;
  clearance_level: string | null;
  official_title: string | null;
  key_fingerprint: string | null;
}

export interface ConnectionRow {
  id: string;
  requester_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  requester?: Profile;
  addressee?: Profile;
}

export type PartyOption =
  | 'Democratic' | 'Republican' | 'Libertarian' | 'Green' | 'Independent'
  | 'Progressivists' | 'Inclusivists' | 'Pragmatists' | 'Innovators'
  | null;

export async function signUp(
  username: string,
  password: string,
  nickname: string,
  party: PartyOption,
): Promise<{ user: { id: string } | null; error: string | null }> {
  const fakeEmail = `${username.toLowerCase()}@votenandi.us`;
  const { data, error } = await supabase.auth.signUp({
    email: fakeEmail,
    password,
  });
  if (error) return { user: null, error: error.message };
  if (!data.user) return { user: null, error: 'Account creation failed. Please try again.' };

  const { error: profileErr } = await supabase.from('profiles').insert({
    id: data.user.id,
    username: username.toLowerCase(),
    nickname,
    party_affiliation: party,
  });
  if (profileErr) {
    return { user: null, error: profileErr.message };
  }
  return { user: { id: data.user.id }, error: null };
}

export async function signIn(
  username: string,
  password: string,
): Promise<{ user: { id: string } | null; error: string | null }> {
  const fakeEmail = `${username.toLowerCase()}@votenandi.us`;
  const { data, error } = await supabase.auth.signInWithPassword({
    email: fakeEmail,
    password,
  });
  if (error) return { user: null, error: error.message };
  return { user: data.user ? { id: data.user.id } : null, error: null };
}

export async function signOutAccount(): Promise<void> {
  await supabase.auth.signOut();
}

export async function getCurrentProfile(): Promise<Profile | null> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, nickname, party_affiliation, has_voted, bio, avatar_url, created_at, full_legal_name, agency_id, clearance_level, official_title, key_fingerprint')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (error) return null;
  return data as Profile | null;
}

export async function updateProfile(
  updates: Partial<Pick<Profile, 'nickname' | 'party_affiliation' | 'bio' | 'has_voted' | 'avatar_url' | 'full_legal_name' | 'agency_id' | 'clearance_level' | 'official_title' | 'key_fingerprint'>>,
): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  const { error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', authData.user.id);
  return { error: error?.message ?? null };
}

export async function uploadAvatar(file: File): Promise<{ url: string | null; error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { url: null, error: 'Not signed in.' };

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${authData.user.id}/avatar.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, { upsert: true, contentType: file.type || `image/${ext}` });
  if (upErr) return { url: null, error: upErr.message };

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const url = `${pub.publicUrl}?t=${Date.now()}`;

  const { error: dbErr } = await updateProfile({ avatar_url: url });
  if (dbErr) return { url: null, error: dbErr };

  return { url, error: null };
}

export async function fetchAllProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, nickname, party_affiliation, has_voted, bio, avatar_url, created_at, full_legal_name, agency_id, clearance_level, official_title, key_fingerprint')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function fetchMyConnections(): Promise<ConnectionRow[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from('connections')
    .select('id, requester_id, receiver_id, status, created_at')
    .or(`requester_id.eq.${authData.user.id},receiver_id.eq.${authData.user.id}`);
  if (error) throw error;
  return (data ?? []) as ConnectionRow[];
}

export async function sendConnectionRequest(receiverId: string): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  if (authData.user.id === receiverId) return { error: 'You cannot connect with yourself.' };

  const { error } = await supabase.from('connections').insert({
    requester_id: authData.user.id,
    receiver_id: receiverId,
    status: 'pending',
  });
  return { error: error?.message ?? null };
}

export async function respondToConnection(
  connectionId: string,
  status: 'accepted' | 'declined',
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('connections')
    .update({ status })
    .eq('id', connectionId);
  return { error: error?.message ?? null };
}

export async function lookupUserIdByUsername(username: string): Promise<string | null> {
  const { data } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', username.toLowerCase())
    .maybeSingle();
  return data?.id ?? null;
}

export async function markHasVoted(): Promise<void> {
  await updateProfile({ has_voted: true });
}

// ── Messages (Chat) ────────────────────────────────────────────────

export interface MessageRow {
  id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  read: boolean;
  created_at: string;
}

export async function fetchMessages(otherUserId: string): Promise<MessageRow[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from('messages')
    .select('id, sender_id, receiver_id, body, read, created_at')
    .or(`sender_id.eq.${authData.user.id},receiver_id.eq.${authData.user.id}`)
    .or(`sender_id.eq.${otherUserId},receiver_id.eq.${otherUserId}`)
    .order('created_at', { ascending: true });
  if (error) throw error;

  const mine = (data ?? []).filter(
    m => (m.sender_id === authData.user.id && m.receiver_id === otherUserId) ||
         (m.sender_id === otherUserId && m.receiver_id === authData.user.id),
  );
  return mine as MessageRow[];
}

export async function sendMessage(receiverId: string, body: string): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  if (!body.trim()) return { error: 'Message cannot be empty.' };
  const { error } = await supabase.from('messages').insert({
    sender_id: authData.user.id,
    receiver_id: receiverId,
    body: body.trim(),
  });
  return { error: error?.message ?? null };
}

// ── Chat Attachments ───────────────────────────────────────────────

export interface AttachmentMeta {
  type: 'image' | 'file';
  url: string;
  mimeType: string;
  fileName: string;
}

export async function uploadChatAttachment(file: File): Promise<{ meta: AttachmentMeta | null; error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { meta: null, error: 'Not signed in.' };

  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const filePath = `${authData.user.id}/chat/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, { upsert: false, contentType: file.type || 'application/octet-stream' });
  if (upErr) return { meta: null, error: upErr.message };

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const url = `${pub.publicUrl}?t=${Date.now()}`;

  const isImage = file.type.startsWith('image/');
  return {
    meta: { type: isImage ? 'image' : 'file', url, mimeType: file.type || 'application/octet-stream', fileName: file.name },
    error: null,
  };
}

const ATTACHMENT_PREFIX = '[ATTACHMENT]';
export function isAttachmentBody(body: string): boolean {
  return body.startsWith(ATTACHMENT_PREFIX);
}
export function parseAttachmentBody(body: string): AttachmentMeta | null {
  try {
    const json = body.slice(ATTACHMENT_PREFIX.length);
    return JSON.parse(json) as AttachmentMeta;
  } catch {
    return null;
  }
}
export function buildAttachmentBody(meta: AttachmentMeta): string {
  return `${ATTACHMENT_PREFIX}${JSON.stringify(meta)}`;
}

export async function sendAttachmentMessage(
  receiverId: string,
  meta: AttachmentMeta,
): Promise<{ error: string | null }> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { error: 'Not signed in.' };
  const { error } = await supabase.from('messages').insert({
    sender_id: authData.user.id,
    receiver_id: receiverId,
    body: buildAttachmentBody(meta),
  });
  return { error: error?.message ?? null };
}

export async function markMessagesRead(otherUserId: string): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return;
  await supabase
    .from('messages')
    .update({ read: true })
    .eq('sender_id', otherUserId)
    .eq('receiver_id', authData.user.id)
    .eq('read', false);
}

export async function fetchUnreadMessageCount(): Promise<number> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return 0;
  const { count, error } = await supabase
    .from('messages')
    .select('*', { count: 'exact', head: true })
    .eq('receiver_id', authData.user.id)
    .eq('read', false);
  if (error) return 0;
  return count ?? 0;
}

export async function fetchProfileById(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, nickname, party_affiliation, has_voted, bio, avatar_url, created_at, full_legal_name, agency_id, clearance_level, official_title, key_fingerprint')
    .eq('id', userId)
    .maybeSingle();
  if (error) return null;
  return data as Profile | null;
}

// ── Elections ──────────────────────────────────────────────────────────────────

export interface Election {
  id: string;
  title: string;
  description: string | null;
  start_date: string;
  end_date: string;
  status: 'draft' | 'open' | 'closed' | 'certified';
  created_at: string;
}

export async function fetchActiveElection(): Promise<Election | null> {
  const { data, error } = await supabase
    .from('elections')
    .select('id, title, description, start_date, end_date, status, created_at')
    .eq('status', 'open')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data as Election | null;
}

export async function fetchAllElections(): Promise<Election[]> {
  const { data, error } = await supabase
    .from('elections')
    .select('id, title, description, start_date, end_date, status, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Election[];
}

// ── Precincts ──────────────────────────────────────────────────────────────────

export interface Precinct {
  id: string;
  precinct_code: string;
  name: string;
  state: string;
  county: string | null;
  address: string | null;
}

export async function fetchPrecincts(): Promise<Precinct[]> {
  const { data, error } = await supabase
    .from('precincts')
    .select('id, precinct_code, name, state, county, address')
    .order('precinct_code');
  if (error) throw error;
  return (data ?? []) as Precinct[];
}

// ── Ballot Measures ────────────────────────────────────────────────────────────

export interface BallotMeasure {
  id: string;
  election_id: string;
  title: string;
  description: string | null;
  measure_type: 'yes_no' | 'multi_choice' | 'approval';
  precinct_scope: string | null;
  display_order: number;
}

export interface MeasureOption {
  id: string;
  measure_id: string;
  label: string;
  display_order: number;
}

export async function fetchBallotMeasures(electionId: string): Promise<BallotMeasure[]> {
  const { data, error } = await supabase
    .from('ballot_measures')
    .select('id, election_id, title, description, measure_type, precinct_scope, display_order')
    .eq('election_id', electionId)
    .order('display_order');
  if (error) throw error;
  return (data ?? []) as BallotMeasure[];
}

export async function fetchMeasureOptions(measureId: string): Promise<MeasureOption[]> {
  const { data, error } = await supabase
    .from('measure_options')
    .select('id, measure_id, label, display_order')
    .eq('measure_id', measureId)
    .order('display_order');
  if (error) throw error;
  return (data ?? []) as MeasureOption[];
}

// ── Vote Receipts ──────────────────────────────────────────────────────────────

export interface VoteReceipt {
  id: string;
  election_id: string;
  receipt_hash: string;
  created_at: string;
}

export async function generateVoteReceipt(electionId: string): Promise<string | null> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;
  const { data, error } = await supabase.rpc('generate_vote_receipt', {
    p_user_id: authData.user.id,
    p_election_id: electionId,
  });
  if (error) return null;
  return data as string;
}

export async function fetchMyReceipts(): Promise<VoteReceipt[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from('vote_receipts')
    .select('id, election_id, receipt_hash, created_at')
    .eq('user_id', authData.user.id)
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as VoteReceipt[];
}

// ── Vote Verification (public) ─────────────────────────────────────────────────

export interface VoteVerification {
  id: string;
  receipt_hash: string;
  verified: boolean;
  verified_at: string;
}

export async function verifyVoteByReceipt(receiptHash: string): Promise<VoteVerification | null> {
  const { data, error } = await supabase
    .from('vote_verifications')
    .select('id, receipt_hash, verified, verified_at')
    .eq('receipt_hash', receiptHash)
    .maybeSingle();
  if (error) return null;
  return data as VoteVerification | null;
}

// ── Voter Eligibility ──────────────────────────────────────────────────────────

export interface VoterEligibility {
  id: string;
  election_id: string;
  status: 'eligible' | 'voted' | 'ineligible';
  registered_at: string;
  voted_at: string | null;
}

export async function fetchMyEligibility(electionId: string): Promise<VoterEligibility | null> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;
  const { data, error } = await supabase
    .from('voter_eligibility')
    .select('id, election_id, status, registered_at, voted_at')
    .eq('user_id', authData.user.id)
    .eq('election_id', electionId)
    .maybeSingle();
  if (error) return null;
  return data as VoterEligibility | null;
}

// ── Chat Conversations ─────────────────────────────────────────────────────────

export interface ChatConversation {
  id: string;
  participant_a: string;
  participant_b: string;
  last_message_at: string;
  created_at: string;
}

export async function fetchMyConversations(): Promise<ChatConversation[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from('chat_conversations')
    .select('id, participant_a, participant_b, last_message_at, created_at')
    .or(`participant_a.eq.${authData.user.id},participant_b.eq.${authData.user.id}`)
    .order('last_message_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as ChatConversation[];
}
