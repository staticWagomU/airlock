import type { Boundary, ExecutorResult, TaskPacket } from "@symphony/shared";

export interface ExecutorQueue {
  enqueue(packet: TaskPacket): void;
  listPackets(boundary?: Boundary): TaskPacket[];
  saveResult(result: ExecutorResult): void;
  listResults(boundary?: Boundary): ExecutorResult[];
}

export class InMemoryExecutorQueue implements ExecutorQueue {
  private readonly packets = new Map<string, TaskPacket>();
  private readonly results = new Map<string, ExecutorResult>();

  enqueue(packet: TaskPacket): void {
    this.packets.set(packet.packetId, packet);
  }

  listPackets(boundary?: Boundary): TaskPacket[] {
    const packets = Array.from(this.packets.values());
    return boundary ? packets.filter((packet) => packet.boundary === boundary) : packets;
  }

  saveResult(result: ExecutorResult): void {
    this.results.set(result.packetId, result);
  }

  listResults(boundary?: Boundary): ExecutorResult[] {
    const results = Array.from(this.results.values());
    return boundary ? results.filter((result) => result.boundary === boundary) : results;
  }
}
