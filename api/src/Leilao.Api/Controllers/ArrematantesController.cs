using Leilao.Dados;
using Microsoft.AspNetCore.Mvc;

namespace Leilao.Api.Controllers;

[ApiController]
[Route("arrematantes")]
public sealed class ArrematantesController(ArrematantesDados arrematantes) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<Arrematante>>> Listar() => Ok(await arrematantes.ListarAsync());
}
