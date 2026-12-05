self.SyncCore = {
    ENDPOINT: 'https://jsonplaceholder.typicode.com/posts',

    sincronizarTodo: () => {
        console.log('[Sync] STUB: sincronizarTodo todavía no envía nada');
        return Promise.resolve({ rondines: 0, tickets: 0 });
    }
};