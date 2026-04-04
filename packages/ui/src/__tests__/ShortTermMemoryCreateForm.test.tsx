import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShortTermMemoryCreateForm } from "../ShortTermMemoryCreateForm.js";

afterEach(cleanup);

describe("ShortTermMemoryCreateForm", () => {
  it("renders form with Japanese labels", () => {
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={() => {}} />,
    );

    expect(screen.getByText("テキスト")).toBeDefined();
    expect(screen.getByText("種別")).toBeDefined();
    expect(screen.getByText("タグ（任意）")).toBeDefined();
    expect(screen.getByText("メモリを保存")).toBeDefined();
  });

  it("shows 4 kind pill buttons", () => {
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={() => {}} />,
    );

    expect(screen.getByText("Event")).toBeDefined();
    expect(screen.getByText("Communication")).toBeDefined();
    expect(screen.getByText("Task")).toBeDefined();
    expect(screen.getByText("Code")).toBeDefined();
  });

  it("submit calls onSubmit with text, kind, and tags", () => {
    const onSubmit = vi.fn();
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={onSubmit} />,
    );

    const textarea = screen.getByPlaceholderText(
      "例: 14時からの定例で決まった方針メモ",
    );
    fireEvent.change(textarea, { target: { value: "テスト用メモリ" } });

    const tagsInput = screen.getByPlaceholderText(
      "例: meeting, backend, design",
    );
    fireEvent.change(tagsInput, {
      target: { value: "tag1, tag2, tag3" },
    });

    fireEvent.click(screen.getByText("メモリを保存"));

    expect(onSubmit).toHaveBeenCalledWith({
      text: "テスト用メモリ",
      kind: "task_context",
      tags: ["tag1", "tag2", "tag3"],
    });
  });

  it("submit button is disabled when text is empty", () => {
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={() => {}} />,
    );

    const button = screen.getByText("メモリを保存");
    expect(button.closest("button")?.disabled).toBe(true);
  });

  it("default kind is task_context (Task button selected)", () => {
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={() => {}} />,
    );

    const taskButton = screen.getByText("Task");
    // Selected state has the ice-blue background class
    expect(taskButton.className).toContain("bg-[#F0F6FF]");
    expect(taskButton.className).toContain("border-[#93B5E1]");
  });

  it("tags are split by comma", () => {
    const onSubmit = vi.fn();
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={onSubmit} />,
    );

    const textarea = screen.getByPlaceholderText(
      "例: 14時からの定例で決まった方針メモ",
    );
    fireEvent.change(textarea, { target: { value: "メモ内容" } });

    const tagsInput = screen.getByPlaceholderText(
      "例: meeting, backend, design",
    );
    fireEvent.change(tagsInput, {
      target: { value: "alpha, beta,  gamma " },
    });

    fireEvent.click(screen.getByText("メモリを保存"));

    expect(onSubmit).toHaveBeenCalledWith({
      text: "メモ内容",
      kind: "task_context",
      tags: ["alpha", "beta", "gamma"],
    });
  });

  it("tags are omitted when input is empty", () => {
    const onSubmit = vi.fn();
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={onSubmit} />,
    );

    const textarea = screen.getByPlaceholderText(
      "例: 14時からの定例で決まった方針メモ",
    );
    fireEvent.change(textarea, { target: { value: "タグなしメモ" } });

    fireEvent.click(screen.getByText("メモリを保存"));

    expect(onSubmit).toHaveBeenCalledWith({
      text: "タグなしメモ",
      kind: "task_context",
      tags: undefined,
    });
  });

  it("clicking kind button changes selected kind", () => {
    const onSubmit = vi.fn();
    render(
      <ShortTermMemoryCreateForm boundary="work" onSubmit={onSubmit} />,
    );

    fireEvent.click(screen.getByText("Event"));

    const textarea = screen.getByPlaceholderText(
      "例: 14時からの定例で決まった方針メモ",
    );
    fireEvent.change(textarea, { target: { value: "イベントメモ" } });

    fireEvent.click(screen.getByText("メモリを保存"));

    expect(onSubmit).toHaveBeenCalledWith({
      text: "イベントメモ",
      kind: "event_context",
      tags: undefined,
    });
  });
});
