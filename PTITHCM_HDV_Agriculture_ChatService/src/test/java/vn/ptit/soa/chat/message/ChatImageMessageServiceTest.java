package vn.ptit.soa.chat.message;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import vn.ptit.soa.chat.conversation.Conversation;
import vn.ptit.soa.chat.conversation.ConversationRepository;
import vn.ptit.soa.chat.media.ChatMediaService;
import vn.ptit.soa.chat.media.MediaAssetRepository;

class ChatImageMessageServiceTest {
    private static final String ROOM = "f72a08bd-33d7-4221-9e55-55d5d7f2e2f0";
    private static final String SENDER = "233196d7-d149-451d-8006-91e6563be4f0";
    private static final String RECIPIENT = "e14961fb-7e5a-4613-8837-8cadf6a887de";
    private static final String MEDIA = "9cd756ec-53a1-461c-9960-6c648b157853";
    private final ConversationRepository conversations = mock(ConversationRepository.class);
    private final ChatMessageRepository messages = mock(ChatMessageRepository.class);
    private final MediaAssetRepository media = mock(MediaAssetRepository.class);
    private final ChatOutboxRepository outbox = mock(ChatOutboxRepository.class);
    private ChatMessageService service;

    @BeforeEach
    void setup() {
        service = new ChatMessageService(conversations, messages, media, outbox,
                mock(ApplicationEventPublisher.class));
        when(conversations.findById(ROOM)).thenReturn(Optional.of(new Conversation(ROOM,
                List.of(SENDER, RECIPIENT), null, null, "ACTIVE", Instant.now(), Instant.now())));
        when(messages.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void imageMustBeUnusedAndOwnedBySender() {
        String url = ChatMediaService.url(ROOM, MEDIA);
        assertThrows(IllegalArgumentException.class, () -> service.sendImage(ROOM, SENDER, url));
        verify(messages, never()).insert(any());
        verify(outbox, never()).insert(any());
        when(media.attach(eq(MEDIA), eq(ROOM), eq(SENDER), any())).thenReturn(true);
        ChatMessage sent = service.sendImage(ROOM, SENDER, url);
        assertEquals("IMAGE", sent.messageType());
        assertEquals(url, sent.attachmentUrl());
        ArgumentCaptor<ChatOutboxEvent> event = ArgumentCaptor.forClass(ChatOutboxEvent.class);
        verify(outbox).insert(event.capture());
        assertEquals(List.of(RECIPIENT), event.getValue().recipientIds());
        assertFalse(event.getValue().data().containsKey("attachmentUrl"));
    }

    @Test
    void rejectsExternalAndCrossConversationUrlsBeforeAttaching() {
        assertThrows(IllegalArgumentException.class,
                () -> service.sendImage(ROOM, SENDER, "https://evil.example/image.jpg"));
        assertThrows(IllegalArgumentException.class,
                () -> service.sendImage(ROOM, SENDER, "/learning/conversations/"
                        + RECIPIENT + "/media/" + MEDIA));
        verifyNoInteractions(media);
    }

    @Test
    void secureImageUsesOnlyOfficialUrlAndStillAttachesOnce() {
        String apiUrl = ChatMediaService.apiUrl(ROOM, MEDIA);
        when(media.attach(eq(MEDIA), eq(ROOM), eq(SENDER), any())).thenReturn(true, false);
        ChatMessage sent = service.sendImageSecure(ROOM, SENDER, apiUrl);
        assertEquals(apiUrl, sent.attachmentUrl());
        assertThrows(IllegalArgumentException.class, () -> service.sendImageSecure(ROOM, SENDER, apiUrl));
        assertThrows(IllegalArgumentException.class,
                () -> service.sendImageSecure(ROOM, SENDER, ChatMediaService.url(ROOM, MEDIA)));
        verify(messages, times(1)).insert(any());
        verify(outbox, times(1)).insert(any());
    }

    @Test
    void messageServiceDistinguishesMissingRoomOutsiderAndClosedRoom() {
        when(conversations.findById(ROOM)).thenReturn(Optional.empty());
        assertThrows(ChatMessageService.MissingConversationException.class,
                () -> service.history(ROOM, SENDER, 20, null));
        when(conversations.findById(ROOM)).thenReturn(Optional.of(new Conversation(ROOM,
                List.of(SENDER, RECIPIENT), null, null, "ACTIVE", Instant.now(), Instant.now())));
        assertThrows(ChatMessageService.NotParticipantException.class,
                () -> service.sendText(ROOM, MEDIA, "Hello"));
        when(conversations.findById(ROOM)).thenReturn(Optional.of(new Conversation(ROOM,
                List.of(SENDER, RECIPIENT), null, null, "CLOSED", Instant.now(), Instant.now())));
        assertThrows(ChatMessageService.ClosedConversationException.class,
                () -> service.sendText(ROOM, SENDER, "Hello"));
        verify(messages, never()).insert(any());
    }

    @Test
    void readCannotTargetMissingOrOwnMessage() {
        when(messages.findById(MEDIA)).thenReturn(Optional.empty());
        assertThrows(ChatMessageService.MissingMessageException.class,
                () -> service.markRead(ROOM, RECIPIENT, MEDIA));
        when(messages.findById(MEDIA)).thenReturn(Optional.of(new ChatMessage(MEDIA, ROOM, SENDER,
                "TEXT", "Hello", null, null, false, Instant.now(), null)));
        assertThrows(ChatMessageService.NotReadableMessageException.class,
                () -> service.markRead(ROOM, SENDER, MEDIA));
        verify(messages, never()).markReadIfUnread(any(), any(), any());
    }

    @Test
    void markReadIsIdempotentNeverDoubleDecrementsAndIgnoresOtherRooms() {
        ApplicationEventPublisher publisher = mock(ApplicationEventPublisher.class);
        ChatMessageService msgService = new ChatMessageService(conversations, messages, media, outbox, publisher);
        Instant readAt = Instant.parse("2026-10-19T01:00:00Z");
        ChatMessage unread = new ChatMessage(MEDIA, ROOM, SENDER,
                "TEXT", "Hello", null, null, false, Instant.now(), null);
        ChatMessage read = new ChatMessage(MEDIA, ROOM, SENDER,
                "TEXT", "Hello", null, null, true, unread.createdAt(), readAt);

        // First markRead succeeds and publishes MessageRead
        when(messages.findById(MEDIA)).thenReturn(Optional.of(unread));
        when(messages.markReadIfUnread(eq(MEDIA), eq(ROOM), any())).thenReturn(Optional.of(read));
        when(messages.countUnreadFromOthers(ROOM, RECIPIENT)).thenReturn(0L);
        var first = msgService.markRead(ROOM, RECIPIENT, MEDIA);
        assertTrue(first.isRead());
        assertEquals(readAt, first.readAt());
        assertEquals(0L, first.unreadCount());
        verify(publisher, times(1)).publishEvent(any(ChatRealtimeEvents.MessageRead.class));

        // Repeat markRead (already read) returns same readAt/unreadCount without publishing duplicate event
        when(messages.findById(MEDIA)).thenReturn(Optional.of(read));
        var second = msgService.markRead(ROOM, RECIPIENT, MEDIA);
        assertTrue(second.isRead());
        assertEquals(readAt, second.readAt());
        assertEquals(0L, second.unreadCount());
        verify(messages, times(1)).markReadIfUnread(any(), any(), any());
        verify(publisher, times(1)).publishEvent(any(ChatRealtimeEvents.MessageRead.class));

        // Message in another conversation cannot be marked read from this room
        String otherRoom = "11111111-1111-4111-8111-111111111111";
        when(messages.findById(MEDIA)).thenReturn(Optional.of(new ChatMessage(MEDIA, otherRoom, SENDER,
                "TEXT", "Other", null, null, false, Instant.now(), null)));
        assertThrows(ChatMessageService.MissingMessageException.class,
                () -> msgService.markRead(ROOM, RECIPIENT, MEDIA));
    }
}
