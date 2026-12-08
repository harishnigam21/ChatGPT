"use client";
import { useAppSelector } from "../redux/store";
import { useEffect, useRef } from "react";
import Loader from "./Loader";
import Message from "./Message";
export default function MessageArea() {
  const { selectedChat, pendingTurn } = useAppSelector((store) => store.chat);
  const pending = pendingTurn && pendingTurn.chatId === selectedChat?._id
    ? pendingTurn
    : null;
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedChat?.messages, pending]);
  return (
    <>
      {selectedChat &&
        selectedChat.messages &&
        selectedChat.messages.map((msg) => (
          <Message
            msg={msg}
            selectedChat={selectedChat}
            key={`chat/selected/message/${msg._id}`}
          />
        ))}
      {pending && (
        <>
          <p className="mt-10 max-w-full self-end whitespace-pre-wrap rounded-3xl bg-pri px-4 py-2 text-txpri">
            {pending.prompt}
          </p>
          <div role="status" aria-label="Waiting for a reply" className="w-full flex px-2">
            <Loader size={4} density={2} speed={5} />
          </div>
        </>
      )}
      <div ref={scrollRef} className="w-full"></div>
    </>
  );
}
