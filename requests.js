const server_url = 'http://twserver.alunos.dcc.fc.up.pt:8008';
// const server_url = 'http://localhost:8000';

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

export async function ranking(group) {
    const response = await fetch(`${server_url}/ranking`, {
        method: 'POST',
        body: JSON.stringify({ group })
    });

    return await message(response);
}

// TODO função update
