package no.oystein.internkontroll.platform

import kotlinx.coroutines.IO

actual val IoDispatcher: kotlinx.coroutines.CoroutineDispatcher = kotlinx.coroutines.Dispatchers.IO
