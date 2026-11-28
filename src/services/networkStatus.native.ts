import NetInfo from '@react-native-community/netinfo';

export async function isInternetOnline(): Promise<boolean> {
  try {
    const net = await NetInfo.fetch();
    return Boolean(net.isConnected && net.isInternetReachable !== false);
  } catch {
    return true;
  }
}

export function subscribeToNetworkChange(callback: (online: boolean) => void): () => void {
  const unsubscribe = NetInfo.addEventListener((state) => {
    const online = Boolean(state.isConnected && state.isInternetReachable !== false);
    callback(online);
  });
  return () => {
    unsubscribe();
  };
}
