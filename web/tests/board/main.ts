import { Connection } from '../../src/board/connection';

const said: string[] = [];
const connection = new Connection(`ws://${location.host}/s/atlas/socket`, {
  welcomed: (name) => said.push(`welcome ${name}`),
  heard: (message) => {
    said.push(message.type);
    return message.type !== 'answer';
  },
  lost: () => said.push('lost'),
  shutOut: (refusal) => said.push(typeof refusal === 'string' ? refusal : refusal.code),
});
Object.assign(window, { said, connection });
connection.open();
