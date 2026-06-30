// TownLedger: the shared civic memory of the village.
// Citizens can propose short rules; others vote. When a proposal gains enough
// support it becomes an enacted law, which is fed back into every citizen's
// context so the society actually develops over time.
//
// Proposals that are voted down (or lapse without enough support) are kept in a
// `rejected` list so the village's civic history — including failures — is
// visible. Each proposal records who voted which way, by name.

const EXPIRY_MS = 6 * 60 * 1000; // stale proposals expire if not enacted
let pid = 0;
let lid = 0;
let rid = 0;

export class TownLedger {
  constructor({ activeCount, emit }) {
    this.activeCount = activeCount;
    this.emit = emit; // (type, payload) => void
    this.proposals = []; // open
    this.laws = []; // enacted
    this.rejected = []; // voted down or lapsed
  }

  setActiveCount(n) {
    this.activeCount = n;
  }

  // quorum: support from at least a third of citizens, and more for than against.
  get threshold() {
    return Math.max(3, Math.ceil(this.activeCount / 3));
  }

  propose(citizen, text) {
    text = String(text || "").trim().slice(0, 140);
    if (!text) return null;
    // avoid duplicate spam (against open or recently-rejected)
    if (this.proposals.some((p) => p.text === text)) return null;
    const proposal = {
      id: `p${++pid}`,
      text,
      proposerId: citizen.id,
      proposerName: citizen.name,
      createdAt: Date.now(),
      votes: {}, // citizenId -> { stance, name }
    };
    this.proposals.push(proposal);
    this.emit("proposal", this._publicProposal(proposal));
    return proposal;
  }

  vote(citizen, proposalId, stance) {
    const p = this.proposals.find((x) => x.id === proposalId);
    if (!p) return false;
    if (p.proposerId === citizen.id) return false; // can't vote on your own
    if (stance !== "for" && stance !== "against") return false;
    p.votes[citizen.id] = { stance, name: citizen.name };
    this.emit("vote", { proposalId, citizenId: citizen.id, citizenName: citizen.name, stance });
    this._tryResolve(p);
    return true;
  }

  // Try to enact OR reject based on current tally.
  _tryResolve(p) {
    if (p.enacted || p.rejected) return;
    const forCount = this._count(p, "for");
    const againstCount = this._count(p, "against");
    // enact: enough support and more for than against
    if (forCount >= this.threshold && forCount > againstCount) {
      p.enacted = true;
      p.enactedAt = Date.now();
      const law = {
        id: `l${++lid}`,
        text: p.text,
        enactedAt: p.enactedAt,
        proposerName: p.proposerName,
        votes: this._roll(p),
      };
      this.laws.push(law);
      this.proposals = this.proposals.filter((x) => x.id !== p.id);
      this.emit("law", this._publicLaw(law));
      return;
    }
    // reject: opposition is at or above threshold AND exceeds support
    if (againstCount >= this.threshold && againstCount > forCount) {
      this._reject(p, "defeated");
      return;
    }
  }

  _reject(p, reason) {
    if (p.rejected) return;
    p.rejected = true;
    p.rejectedAt = Date.now();
    p.rejectedReason = reason; // "defeated" | "lapsed"
    const rec = {
      id: `r${++rid}`,
      text: p.text,
      proposerName: p.proposerName,
      rejectedAt: p.rejectedAt,
      reason,
      votes: this._roll(p),
    };
    this.rejected.push(rec);
    this.proposals = this.proposals.filter((x) => x.id !== p.id);
    this.emit("rejected", this._publicRejected(rec));
  }

  // Drop proposals that never gained traction -> mark as lapsed (rejected).
  tick(now = Date.now()) {
    const before = this.proposals.length;
    this.proposals = this.proposals.filter((p) => {
      const stale = now - p.createdAt > EXPIRY_MS;
      if (stale) this._reject(p, "lapsed");
      return !stale;
    });
    return before - this.proposals.length;
  }

  // A compact summary of enacted laws, injected into citizen context.
  lawsSummary() {
    if (this.laws.length === 0) return "No laws have been enacted yet.";
    return this.laws.map((l, i) => `${i + 1}. ${l.text}`).join("\n");
  }

  openProposalsFor(citizen) {
    return this.proposals
      .filter((p) => p.proposerId !== citizen.id && !p.votes[citizen.id])
      .slice(0, 3);
  }

  _count(p, stance) {
    return Object.values(p.votes).filter((v) => v.stance === stance).length;
  }

  // voter roll: { for: [names], against: [names] }
  _roll(p) {
    const roll = { for: [], against: [] };
    for (const v of Object.values(p.votes)) {
      roll[v.stance].push(v.name);
    }
    return roll;
  }

  _publicProposal(p) {
    return {
      id: p.id,
      text: p.text,
      proposerName: p.proposerName,
      for: this._count(p, "for"),
      against: this._count(p, "against"),
      threshold: this.threshold,
      voters: this._roll(p),
    };
  }

  _publicLaw(l) {
    return {
      id: l.id,
      text: l.text,
      enactedAt: l.enactedAt,
      proposerName: l.proposerName,
      voters: l.votes || { for: [], against: [] },
    };
  }

  _publicRejected(r) {
    return {
      id: r.id,
      text: r.text,
      proposerName: r.proposerName,
      rejectedAt: r.rejectedAt,
      reason: r.reason,
      voters: r.votes || { for: [], against: [] },
    };
  }

  snapshot() {
    return {
      proposals: this.proposals.map((p) => this._publicProposal(p)),
      laws: this.laws.map((l) => this._publicLaw(l)),
      rejected: this.rejected.map((r) => this._publicRejected(r)),
    };
  }

  serialize() {
    return { proposals: this.proposals, laws: this.laws, rejected: this.rejected };
  }

  hydrate(data) {
    if (!data) return;
    this.proposals = data.proposals || [];
    this.laws = data.laws || [];
    this.rejected = data.rejected || [];
    // restore id counters so new ids don't collide
    pid = Math.max(pid, ...this.proposals.map((p) => parseInt(String(p.id).slice(1)) || 0), 0);
    lid = Math.max(lid, ...this.laws.map((l) => parseInt(String(l.id).slice(1)) || 0), 0);
    rid = Math.max(rid, ...this.rejected.map((r) => parseInt(String(r.id).slice(1)) || 0), 0);
  }
}
