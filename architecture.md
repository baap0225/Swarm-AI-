# Architecture Plan: Chat Interface CSS/HTML Improvements

This document outlines the architectural changes required to refactor and improve the chat interface's frontend code.

## 1. Project Goals

- **Decouple CSS and HTML**: Move inline CSS to an external stylesheet.
- **Improve Maintainability**: Introduce a more structured and modular CSS architecture.
- **Enhance Semantics & Accessibility**: Refactor the HTML to use more semantic tags and add ARIA attributes.
- **Visual Polish**: Improve the user interface with better styling for key components.

## 2. High-Level Architectural Changes

- **External Stylesheet**: All CSS will be moved from `public/index.html` to a new file: `public/css/app.css`.
- **Component-Based CSS**: Styles will be organized into components (e.g., `message`, `chat-input`, `agent-selector`).
- **Semantic HTML**: The current `div`-based layout will be replaced with semantic elements like `<header>`, `<main>`, and `<footer>`.

## 3. Proposed File Structure

```
public/
├── css/
│   └── app.css       # New CSS file
└── index.html      # Refactored HTML
```

## 4. Detailed Specifications

### 4.1. `public/index.html` Refactoring

- **Remove `<style>` block**: The entire `<style>` tag and its contents will be removed.
- **Link External Stylesheet**: Add the following tag in the `<head>`:
  ```html
  <link rel="stylesheet" href="/css/app.css">
  ```
- **Update HTML Structure**: The `<body>` will be refactored as follows:

  ```html
  <body>
    <header class="app-header">
      <!-- Agent Selector Content -->
      <div id="agent-selector">...</div>
    </header>

    <main id="chat-container" class="chat-main" aria-live="polite">
      <!-- Chat messages will be rendered here -->
    </main>

    <footer class="app-footer">
      <div id="console-toggle" onclick="toggleConsole()">▼ Console Logs Drawer</div>
      <div id="console-drawer"></div>
      <div id="input-container" class="chat-input-form">
        <input type="text" id="message-input" ... aria-label="Message input">
        <button id="send-button" ... aria-label="Send message">Send</button>
      </div>
    </footer>

    <script>
      // Javascript remains the same
    </script>
  </body>
  ```
- **Update Message Elements**: The `renderMessage` function in the script should be updated to add a small avatar/indicator for the sender's role.

  ```javascript
  // Example modification in renderMessage
  messageElement.innerHTML = `<div class="avatar ${message.role}-avatar"></div><div class="content">${message.content}</div>`;
  ```

### 4.2. `public/css/app.css` (New File)

This file will contain all the application styles, organized by section.

```css
/* public/css/app.css */

/* 1. CSS Variables & Root Styles */
:root {
  /* ... color variables ... */
}

body {
  /* ... base body styles ... */
}

/* 2. Layout */
.app-header { /* ... styles for header ... */ }
.chat-main { /* ... styles for main chat area ... */ }
.app-footer { /* ... styles for footer ... */ }

/* 3. Component: Message */
.message {
  display: flex;
  align-items: flex-end;
  /* ... other base message styles ... */
}
.message .avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  margin-right: 12px;
  background-color: var(--system-color); /* Default */
}
.message .content {
  /* ... styles for the text part of the message ... */
}

/* Avatar colors per role */
.developer-avatar { background-color: var(--developer-color); }
.architect-avatar { background-color: var(--architect-color); }
/* ... etc. for other roles ... */

/* Message alignment modifiers */
.user-message {
  flex-direction: row-reverse;
}
.user-message .avatar {
  margin-right: 0;
  margin-left: 12px;
}

/* 4. Component: Chat Input Form */
.chat-input-form {
  /* ... styles for the input container ... */
}
#message-input { /* ... input styles ... */ }
#send-button { /* ... button styles ... */ }

/* 5. Component: Agent Selector */
#agent-selector { /* ... styles ... */ }
.agent-btn { /* ... styles ... */ }

/* 6. Component: Console Drawer */
#console-toggle { /* ... styles ... */ }
#console-drawer { /* ... styles ... */ }

/* 7. Animations & Transitions */
.message {
  animation: slideInUp 0.3s ease-out;
}

@keyframes slideInUp {
  from {
    opacity: 0;
    transform: translateY(15px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 8. Media Queries for Responsiveness */
@media (max-width: 768px) {
  .message {
    max-width: 90%;
  }
  /* ... other responsive adjustments ... */
}
```

## 5. Implementation Plan

1.  **Create `public/css/app.css`**: Create the new stylesheet file.
2.  **Migrate Styles**: Copy all rules from the `<style>` block in `index.html` to `app.css`.
3.  **Refactor `index.html`**:
    *   Update the HTML structure to use `<header>`, `<main>`, `<footer>`.
    *   Remove the inline `<style>` block.
    *   Link `public/css/app.css` in the `<head>`.
    *   Add specified ARIA attributes.
4.  **Refactor CSS**:
    *   Organize `app.css` according to the component structure defined above.
    *   Update selectors to match the new HTML structure and classes.
    *   Add styles for the new `.avatar` elements.
5.  **Update Javascript**: Modify the `renderMessage` function to include the HTML for avatars.
6.  **Testing**:
    *   Verify all styles are applied correctly.
    *   Test chat functionality.
    *   Test responsiveness on different screen sizes.

## Obsidian Backlinks
- Author: [[prompts/architect.md|Architect Agent]]
- System Hub: [[SWARM_MAP.md]]
- Downstream: [[DESIGN_NOTES.md]]
