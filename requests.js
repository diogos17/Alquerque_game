// const server_url = 'http://twserver.alunos.dcc.fc.up.pt:8008';
// const server_url = 'http://localhost:8000';
const server_url = '.';
// const server_url = 'http://192.168.1.200:8000';

export async function message(response) {
    if (response.ok) {
        let msg = await response.json();

        if ('error' in msg) {
            throw new Error(msg.error);
        } else {
            return msg;
        }
    } else {
        throw new Error('Invalid status');
    }
}

export async function register(nick, password) {
    const response = await fetch(`${server_url}/register`, {
        method: 'POST',
        body: JSON.stringify({ nick, password })
    });

    return await message(response);
}

export async function join(group, nick, password) {
    const response = await fetch(`${server_url}/join`, {
        method: 'POST',
        body: JSON.stringify({ group, nick, password })
    });

    return await message(response);
}

export async function leave(nick, password, game) {
    const response = await fetch(`${server_url}/leave`, {
        method: 'POST',
        body: JSON.stringify({ nick, password, game })
    });

    return await message(response);
}

export async function draw(nick, password, game) {
    const response = await fetch(`${server_url}/draw`, {
        method: 'POST',
        body: JSON.stringify({ nick, password, game })
    });

    return await message(response);
}

export async function notify(nick, password, game, position) {
    const response = await fetch(`${server_url}/notify`, {
        method: 'POST',
        body: JSON.stringify({ nick, password, game, position })
    });

    return await message(response);
}

export async function ranking(group){
    const response = await fetch(`${server_url}/ranking`, {
        method: 'POST',
        body: JSON.stringify({ group })
    });

    return await message(response);
}

export function newEventSource(game, nick, errorFunc, msgFunc) {
    const url = `${server_url}/update?nick=${encodeURIComponent(nick)}&game=${encodeURIComponent(game)}`;
    const eventSource = new EventSource(url);

    eventSource.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.error) {
            errorFunc(new Error(data.error));
            return ;
        }
        msgFunc(data);
    }

    eventSource.onerror = (err) => {errorFunc(err); };

    return eventSource;
}

